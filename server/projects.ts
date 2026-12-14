import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { SqlError, type Connection } from 'mariadb';
import type { Plugin } from 'vite';
import { isTemplateList, parseProjectJson } from '../src/lib/storage';
import type { ArticleTemplate, Project } from '../src/types';
import { normalizeProject, normalizeTemplates, readRows, readTemplateRows, writeRows, writeTemplateRows } from './bookRows';
import { LOCAL_USER, prepareDatabase, type Connect } from './database';

export const validBookId = (id: string) => /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(id);
export const MAX_BYTES = 10_000_000;
export const revisionOf = (contents: string) => createHash('sha256').update(contents).digest('hex');
export const projectRevision = (project: Project) => revisionOf(JSON.stringify(normalizeProject(project)));

/** A failure whose message is safe and useful to show the author. */
export class BookError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
export class RevisionConflict extends BookError {
  constructor() { super('This book changed in another tab or Storyforge. Export your unsaved work, then load the latest saved book before editing again.', 409); }
}

export class TemplateConflict extends BookError {
  constructor() { super('Your templates changed in another tab. The list is now up to date; check it, then save again.', 409); }
}

const templatesRevision = (templates: ArticleTemplate[]) => revisionOf(JSON.stringify(normalizeTemplates(templates)));
const DAMAGED = 'The saved book is damaged. Import a backup as a new book.';
const usable = (project: Project | null): project is Project => project !== null && parseProjectJson(JSON.stringify(project)) !== null;

function bookError(error: unknown): unknown {
  if (error instanceof BookError) return error;
  const { code, sqlMessage } = error as SqlError;
  if (error instanceof SqlError && code === 'ER_DUP_ENTRY') return new BookError('That book already exists.', 409);
  if (error instanceof SqlError && (code === 'ER_LOCK_WAIT_TIMEOUT' || code === 'ER_LOCK_DEADLOCK')) return new BookError('Another save is in progress. Try again after it finishes.', 503);
  // stderr only: stdout carries the MCP protocol. sqlMessage excludes the statement and its prose.
  console.error(`loreDNA database error: ${code ?? ''} ${sqlMessage ?? (error as Error).message}`);
  if (error instanceof SqlError && (code === 'ER_DATA_TOO_LONG' || code === 'ER_WARN_DATA_OUT_OF_RANGE')) return new BookError('A field is too large to save.', 400);
  return new BookError('The book database could not be used. Check that MariaDB is running and that the LOREDNA_DB_ settings in .env are correct, then try again.', 503);
}

/** One user's library. Every query is limited to that user's books, templates and history. */
export class ProjectStore {
  private writes = new Map<string, Promise<unknown>>();
  private schema?: Promise<void>;
  /** `legacyDirectory` is where versions before MariaDB kept books as JSON files. */
  constructor(private connect: Connect, private legacyDirectory?: string, private userId = LOCAL_USER) {}

  private async transaction<T>(begin: string, work: (connection: Connection) => Promise<T>): Promise<T> {
    let connection: Connection | undefined;
    try {
      connection = await this.connect();
      // A dropped connection also rejects the running query; without a listener it would crash the server.
      connection.on('error', () => {});
      this.schema ??= prepareDatabase(connection);
      await this.schema.catch(error => { this.schema = undefined; throw error; });
      await connection.query(begin);
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection?.rollback().catch(() => {});
      throw bookError(error);
    } finally { await connection?.end().catch(() => {}); }
  }

  private snapshot<T>(work: (connection: Connection) => Promise<T>) {
    return this.transaction('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY', work);
  }

  async read(id: string): Promise<{ project: Project; revision: string }> {
    if (!validBookId(id)) throw new BookError('Invalid book identifier.', 400);
    const [book] = await this.snapshot(connection => readRows(connection, this.userId, id));
    if (!book) throw new BookError('Book not found.', 404);
    if (!usable(book.project)) throw new BookError(DAMAGED, 500);
    return { project: book.project, revision: projectRevision(book.project) };
  }

  /** `emptied` means the author deleted their books, so the app must not offer the sample again. */
  async list(): Promise<{ projects: { id: string; project: Project; revision: string }[]; warning?: string; emptied?: true }> {
    const { books, emptied } = await this.snapshot(async connection => {
      const books = await readRows(connection, this.userId);
      if (books.length) return { books, emptied: false };
      const deleted = await connection.execute<unknown[]>('SELECT id FROM users WHERE id = ? AND last_book_deleted_at IS NOT NULL', [this.userId]);
      return { books, emptied: deleted.length > 0 };
    });
    if (emptied) return { projects: [], emptied };
    if (!books.length && this.legacyDirectory) {
      // Opening an empty library creates the sample and may re-import an old browser copy
      // under the same ID as a newer file. Wait for the author's real books instead.
      const waiting = (await readdir(this.legacyDirectory).catch(() => [])).filter(name => name.endsWith('.json') && !name.startsWith('.'));
      if (waiting.length) throw new BookError(`${waiting.length} book file(s) from an earlier version are waiting in ${this.legacyDirectory}. Run "npm run db:import" to move them into MariaDB, or move them out of that folder to start fresh.`, 409);
    }
    const projects = books.flatMap(({ id, project }) => usable(project) ? [{ id, project, revision: projectRevision(project) }] : []);
    const skipped = books.length - projects.length;
    return { projects, warning: skipped ? `${skipped} book(s) in the database could not be opened. They have been left untouched.` : undefined };
  }

  async save(id: string, project: Project, create = false, expectedRevision?: string, backup = false): Promise<string> {
    if (!validBookId(id) || !parseProjectJson(JSON.stringify(project))) throw new BookError('Invalid project.', 400);
    const next = normalizeProject(project);
    const contents = JSON.stringify(next);
    if (Buffer.byteLength(contents) > MAX_BYTES) throw new BookError('Books must be smaller than 10 MB.', 413);
    return this.inOrder(id, () => this.transaction('START TRANSACTION', async connection => {
      if (create) { await writeRows(connection, this.userId, id, next); return revisionOf(contents); }
      const current = await this.lockBook(connection, id, expectedRevision);
      if (backup) await this.insertHistory(connection, id, current.revision, JSON.stringify(current.project));
      await writeRows(connection, this.userId, id, next, current.project);
      return revisionOf(contents);
    }));
  }

  /** Permanently removes a book with its chapters, articles, templates and earlier versions. */
  async delete(id: string, expectedRevision: string): Promise<void> {
    if (!validBookId(id)) throw new BookError('Invalid book identifier.', 400);
    await this.inOrder(id, () => this.transaction('START TRANSACTION', async connection => {
      await this.lockBook(connection, id, expectedRevision);
      await connection.execute('DELETE FROM book_history WHERE user_id = ? AND book_id = ?', [this.userId, id]);
      await connection.execute('DELETE FROM books WHERE user_id = ? AND id = ?', [this.userId, id]);
      await connection.execute('UPDATE users SET last_book_deleted_at = CURRENT_TIMESTAMP WHERE id = ?', [this.userId]);
    }));
  }

  /** Every writer locks the book row first, so the revision check and the write are one step. */
  private async lockBook(connection: Connection, id: string, expectedRevision?: string): Promise<{ project: Project; revision: string }> {
    await connection.execute('SELECT id FROM books WHERE id = ? AND user_id = ? FOR UPDATE', [id, this.userId]);
    const [current] = await readRows(connection, this.userId, id);
    if (!current) throw new BookError('Book not found.', 404);
    if (!usable(current.project)) throw new BookError(DAMAGED, 500);
    const revision = projectRevision(current.project);
    if (expectedRevision !== undefined && expectedRevision !== revision) throw new RevisionConflict();
    return { project: current.project, revision };
  }

  /** Keeps this process's writes to a book in call order; the row lock covers other processes. */
  private async inOrder<T>(id: string, write: () => Promise<T>): Promise<T> {
    const pending = (this.writes.get(id) ?? Promise.resolve()).catch(() => {}).then(write);
    this.writes.set(id, pending);
    try { return await pending; }
    finally { if (this.writes.get(id) === pending) this.writes.delete(id); }
  }

  /** Templates the author has made available in every book. */
  async readTemplates(): Promise<{ templates: ArticleTemplate[]; revision: string }> {
    const templates = await this.snapshot(connection => readTemplateRows(connection, this.userId));
    if (!isTemplateList(templates)) throw new BookError('A template for all your books is damaged. Templates have been left untouched.', 500);
    return { templates, revision: templatesRevision(templates) };
  }

  async saveTemplates(templates: ArticleTemplate[], expectedRevision: string): Promise<string> {
    if (!isTemplateList(templates)) throw new BookError('Those are not valid templates.', 400);
    const next = normalizeTemplates(templates);
    return this.transaction('START TRANSACTION', async connection => {
      const current = await readTemplateRows(connection, this.userId, true);
      if (!isTemplateList(current) || templatesRevision(current) !== expectedRevision) throw new TemplateConflict();
      await writeTemplateRows(connection, this.userId, next, current);
      return templatesRevision(next);
    });
  }

  private insertHistory(connection: Connection, id: string, revision: string, document: string) {
    return connection.execute('INSERT INTO book_history (user_id, book_id, revision, document) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE revision = revision', [this.userId, id, revision, document]);
  }

  /** Versions replaced by MCP writes, oldest first. */
  listHistory(): Promise<{ id: string; revision: string }[]> {
    return this.snapshot(connection => connection.execute('SELECT book_id AS id, revision FROM book_history WHERE user_id = ? ORDER BY saved_at, book_id, revision', [this.userId]));
  }

  async readHistory(id: string, revision: string): Promise<string> {
    const [row] = await this.snapshot(connection => connection.execute<{ document: string }[]>('SELECT document FROM book_history WHERE user_id = ? AND book_id = ? AND revision = ?', [this.userId, id, revision]));
    if (!row) throw new BookError('That earlier version was not found.', 404);
    return row.document;
  }

  async addHistory(id: string, revision: string, document: string): Promise<void> {
    await this.transaction('START TRANSACTION', connection => this.insertHistory(connection, id, revision, document));
  }
}

export function projectMiddleware(store: ProjectStore) {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url?.split('?')[0];
    if (path !== '/api/templates' && path !== '/api/projects' && !path?.startsWith('/api/projects/')) { next(); return; }
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    // This is a local library API, only accessible from this app's own origin.
    if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}` && req.headers.origin !== `https://${req.headers.host}`) {
      reply(403, { error: 'Use the app on this server to manage books.' }); return;
    }
    try {
      if (req.method === 'GET' && path === '/api/projects') { reply(200, await store.list()); return; }
      const templates = path === '/api/templates';
      if (templates && req.method === 'GET') { reply(200, await store.readTemplates()); return; }
      const id = path?.slice('/api/projects/'.length) ?? '';
      if (!templates && !validBookId(id)) { reply(400, { error: 'Invalid book identifier.' }); return; }
      if (!templates && req.method === 'GET') { reply(200, await store.read(id)); return; }
      const deleting = !templates && req.method === 'DELETE';
      if (req.method !== 'PUT' && !deleting && (templates || req.method !== 'POST')) { reply(405, { error: 'Method not supported.' }); return; }
      const expected = req.headers['if-match'];
      if ((req.method === 'PUT' || deleting) && (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected))) {
        reply(428, { error: 'Reload loreDNA to protect your work from concurrent edits.' }); return;
      }
      if (deleting) { await store.delete(id, expected as string); reply(200, { ok: true }); return; }
      if (!req.headers['content-type']?.startsWith('application/json')) { reply(415, { error: 'Expected a JSON project.' }); return; }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BYTES) { reply(413, { error: `${templates ? 'Templates' : 'Books'} must be smaller than 10 MB.` }); return; }
        chunks.push(Buffer.from(chunk));
      }
      const body = Buffer.concat(chunks).toString('utf8');
      if (templates) {
        let list: unknown;
        try { list = JSON.parse(body); } catch { /* Reported as invalid below. */ }
        if (!isTemplateList(list)) { reply(400, { error: 'Those are not valid templates.' }); return; }
        reply(200, { ok: true, revision: await store.saveTemplates(list, expected as string) }); return;
      }
      const project = parseProjectJson(body);
      if (!project) { reply(400, { error: 'That is not a valid loreDNA project.' }); return; }
      const revision = await store.save(id, project, req.method === 'POST', typeof expected === 'string' ? expected : undefined);
      reply(200, { ok: true, revision });
    } catch (error) {
      if (error instanceof BookError) reply(error.status, { error: error.message });
      else reply(500, { error: 'The book could not be saved, opened or deleted. Please try again.' });
    }
  };
}

export function localProjects(store: ProjectStore): Plugin {
  const middleware = projectMiddleware(store);
  return {
    name: 'loredna-local-projects',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}
