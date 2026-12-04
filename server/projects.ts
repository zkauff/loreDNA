import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { parseProjectJson } from '../src/lib/storage';
import type { Project } from '../src/types';

export const validBookId = (id: string) => /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(id);
export const MAX_BYTES = 10_000_000;
export const revisionOf = (contents: string) => createHash('sha256').update(contents).digest('hex');
export class RevisionConflict extends Error {
  constructor() { super('This book changed in another tab or Storyforge. Export your unsaved work, then load the latest saved book before editing again.'); }
}

async function readBook(path: string): Promise<string> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error('Invalid project file.');
    return await file.readFile('utf8');
  } finally { await file.close(); }
}

export class ProjectFiles {
  private writes = new Map<string, Promise<void>>();
  constructor(private directory: string) {}

  async read(id: string): Promise<{ project: Project; revision: string }> {
    if (!validBookId(id)) throw new Error('Invalid book identifier.');
    const raw = await readBook(join(this.directory, `${id}.json`));
    const project = parseProjectJson(raw);
    if (!project) throw new Error('The project file is damaged. Import a backup as a new book.');
    return { project, revision: revisionOf(raw) };
  }

  async list(): Promise<{ projects: { id: string; project: Project; revision: string }[]; warning?: string }> {
    await mkdir(this.directory, { recursive: true });
    const files = (await readdir(this.directory, { withFileTypes: true }))
      .filter(file => file.isFile() && file.name.endsWith('.json'));
    const projects: { id: string; project: Project; revision: string }[] = [];
    let skipped = 0;
    for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
      const id = file.name.slice(0, -5);
      if (!validBookId(id)) { skipped++; continue; }
      try {
        projects.push({ id, ...await this.read(id) });
      } catch { skipped++; }
    }
    return { projects, warning: skipped ? `${skipped} project file(s) could not be opened. Those files have been left untouched.` : undefined };
  }

  async save(id: string, project: Project, create = false, expectedRevision?: string, backup = false): Promise<string> {
    if (!validBookId(id) || !parseProjectJson(JSON.stringify(project))) throw new Error('Invalid project.');
    const contents = `${JSON.stringify(project, null, 2)}\n`;
    if (Buffer.byteLength(contents) > MAX_BYTES) throw new Error('Books must be smaller than 10 MB.');
    const pending = (this.writes.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      await mkdir(this.directory, { recursive: true });
      // Shared by the browser API and independent MCP processes. Never steal a lock:
      // a crashed writer leaves an explicit, recoverable lock instead of losing edits.
      const lock = join(this.directory, `.${id}.lock`);
      const deadline = Date.now() + 5000;
      for (;;) {
        try { await mkdir(lock); break; }
        catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
          if (Date.now() >= deadline) throw new Error('This book is busy. Try again after the other save finishes.');
          await new Promise(resolve => setTimeout(resolve, 25));
        }
      }
      try {
        const path = join(this.directory, `${id}.json`);
        if (create) { await writeFile(path, contents, { flag: 'wx', mode: 0o600 }); return; }
        // Do not recreate a missing book or silently replace an invalid file.
        const previous = await readBook(path);
        if (!parseProjectJson(previous)) throw new Error('The project file is damaged. Import a backup as a new book.');
        if (expectedRevision !== undefined && expectedRevision !== revisionOf(previous)) throw new RevisionConflict();
        if (backup) {
          await mkdir(join(this.directory, '.history'), { recursive: true, mode: 0o700 });
          await writeFile(join(this.directory, '.history', `${id}-${revisionOf(previous)}.json`), previous, { flag: 'wx', mode: 0o600 })
            .catch(error => { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; });
        }
        const temporary = join(this.directory, `.${id}-${randomUUID()}.tmp`);
        try {
          await writeFile(temporary, contents, { flag: 'wx', mode: 0o600 });
          await rename(temporary, path);
        } finally { await unlink(temporary).catch(() => {}); }
      } finally { await rmdir(lock); }
    });
    this.writes.set(id, pending);
    try { await pending; return revisionOf(contents); }
    finally { if (this.writes.get(id) === pending) this.writes.delete(id); }
  }
}

export function projectMiddleware(directory: string) {
  const files = new ProjectFiles(directory);
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = req.url?.split('?')[0];
    if (path !== '/api/projects' && !path?.startsWith('/api/projects/')) { next(); return; }
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    // This is a local filesystem API, only accessible from this app's own origin.
    if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}` && req.headers.origin !== `https://${req.headers.host}`) {
      reply(403, { error: 'Use the app on this server to manage books.' }); return;
    }
    try {
      if (req.method === 'GET' && path === '/api/projects') { reply(200, await files.list()); return; }
      const id = path?.slice('/api/projects/'.length) ?? '';
      if (!validBookId(id)) { reply(400, { error: 'Invalid book identifier.' }); return; }
      if (req.method === 'GET') { reply(200, await files.read(id)); return; }
      if (req.method !== 'PUT' && req.method !== 'POST') { reply(405, { error: 'Method not supported.' }); return; }
      const expected = req.headers['if-match'];
      if (req.method === 'PUT' && (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected))) {
        reply(428, { error: 'Reload loreDNA to protect this book from concurrent edits.' }); return;
      }
      if (!req.headers['content-type']?.startsWith('application/json')) { reply(415, { error: 'Expected a JSON project.' }); return; }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > MAX_BYTES) { reply(413, { error: 'Books must be smaller than 10 MB.' }); return; }
        chunks.push(Buffer.from(chunk));
      }
      const project = parseProjectJson(Buffer.concat(chunks).toString('utf8'));
      if (!project) { reply(400, { error: 'That is not a valid loreDNA project.' }); return; }
      const revision = await files.save(id, project, req.method === 'POST', typeof expected === 'string' ? expected : undefined);
      reply(200, { ok: true, revision });
    } catch (error) {
      if (error instanceof RevisionConflict) { reply(409, { error: error.message }); return; }
      const code = (error as NodeJS.ErrnoException).code;
      reply(code === 'EEXIST' ? 409 : code === 'ENOENT' ? 404 : 500, {
        error: code === 'EEXIST' ? 'That book already exists.' : 'The book could not be saved or opened. Check the local projects folder and try again.',
      });
    }
  };
}

export function localProjects(directory: string): Plugin {
  const middleware = projectMiddleware(directory);
  return {
    name: 'loredna-local-projects',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}
