import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { connector } from '../server/database';
import { BookError, ProjectStore, RevisionConflict, TemplateConflict, projectMiddleware, revisionOf, validBookId } from '../server/projects';
import { bookId, cacheDraft, createBook, deleteBook, loadBooks, newBook, persistBook, readDraft, rememberBook } from '../src/lib/projects';
import { seedProject } from '../src/data';
import { starterTemplates } from '../src/lib/articles';
import type { ArticleTemplate, Project } from '../src/types';
import { createTestDatabase, hasDatabase, type TestDatabase } from './database';

async function send(middleware: ReturnType<typeof projectMiddleware>, method: string, url: string, body = '', headers: Record<string, string> = {}) {
  const req = Object.assign(Readable.from([Buffer.from(body)]), { method, url, headers: { host: '127.0.0.1:5173', 'content-type': 'application/json', ...headers } });
  let status = 0, result = '';
  const res = { writeHead: (code: number) => { status = code; }, end: (value: string) => { result = value; } };
  await middleware(req as IncomingMessage, res as unknown as ServerResponse, () => {});
  return { status, body: JSON.parse(result) };
}

describe.skipIf(!hasDatabase)('books in MariaDB', () => {
  let database: TestDatabase;
  let store: ProjectStore;
  beforeEach(async () => { database = await createTestDatabase(); store = new ProjectStore(database.connect); });
  afterEach(async () => { vi.restoreAllMocks(); await database.drop(); });

  it('saves and reopens independent books including an empty bible and separate templates', async () => {
    const fresh = newBook('The Lantern House', 'A novel');
    await store.save('first', seedProject, true);
    await store.save('second', fresh, true);
    fresh.scenes[0].html = '<p>A new beginning.</p>';
    fresh.templates = [];
    await store.save('second', fresh);
    const reopened = await new ProjectStore(database.connect).list();
    expect(reopened.projects).toEqual([{ id: 'first', project: seedProject, revision: expect.any(String) }, { id: 'second', project: fresh, revision: expect.any(String) }]);
  });

  it('round-trips everything a backup can contain', async () => {
    const article = { ...seedProject.articles[0], parentId: undefined };
    const project = {
      ...structuredClone(seedProject), coverColor: '#A1b2C3', futureSetting: { nested: [1, null] },
      scenes: [
        // IDs differing only by case or trailing space are distinct in JavaScript.
        ...['x', 'X', 'x ', 'é', 'e'].map((id, index) => ({ ...seedProject.scenes[0], id, chapter: index + 1, html: `<p title="it's">\\ 🗝️ ${id} \u0000 ?</p>  ` })),
        { ...seedProject.scenes[0], id: 'note', wordGoal: 1200 },
      ],
      articles: [
        { ...article, id: 'absent', status: undefined, tags: undefined, pinned: undefined },
        { ...article, id: 'null-parent', parentId: null, status: 'draft', tags: [], pinned: false },
        { ...article, id: 'child', parentId: 'absent', status: 'canon', tags: ['Öl'], pinned: true, relatedIds: ['gone'], facts: [{ label: 'Eyes', value: '灰', source: 'ch. 1' }] },
      ],
      templates: undefined,
    } as unknown as Project;
    const revision = await store.save('book', project, true);
    const reread = await store.read('book');
    // The JSON copy drops undefined fields, so this also checks that absent stays absent.
    expect(reread.project).toStrictEqual(JSON.parse(JSON.stringify(project)));
    expect(reread.revision).toBe(revision);
    expect(await store.save('book', reread.project, false, revision)).toBe(revision);
  });

  it('keeps its revision stable when text contains half of a surrogate pair', async () => {
    const project = newBook('Broken \ud83d emoji', '');
    const revision = await store.save('book', project, true);
    expect(await store.read('book')).toMatchObject({ revision, project: { title: 'Broken \ufffd emoji' } });
  });

  it('stores a book near the size limit in a single scene and rejects a larger one', async () => {
    const project = newBook('Long', '');
    project.scenes[0].html = `<p>${'"\''.repeat(3_300_000 - 1000)}</p>`;
    const revision = await store.save('long', project, true);
    expect((await store.read('long')).revision).toBe(revision);
    await store.save('long', { ...project, subtitle: 'Edited' }, false, revision, true);
    expect(await store.listHistory()).toEqual([{ id: 'long', revision }]);
    project.scenes[0].html += 'x'.repeat(200_000);
    await expect(store.save('long', project)).rejects.toThrow(/10 MB/);
  });

  it('reorders, edits, adds and removes records, touching only rows that changed', async () => {
    const project = newBook('Order', '');
    const scene = project.scenes[0];
    project.scenes = ['a', 'b', 'c'].map((id, index) => ({ ...scene, id, chapter: index + 1 }));
    await store.save('book', project, true);
    await database.admin.query('CREATE TABLE touched (id VARCHAR(10))');
    await database.admin.query('CREATE TRIGGER watch_scenes AFTER UPDATE ON scenes FOR EACH ROW INSERT INTO touched VALUES (NEW.id)');
    const edited = structuredClone(project);
    edited.scenes[1].html = '<p>Changed</p>';
    await store.save('book', edited);
    expect(await database.admin.query('SELECT id FROM touched')).toEqual([{ id: 'b' }]);
    edited.scenes = [{ ...scene, id: 'new' }, edited.scenes[2], edited.scenes[0]];
    await store.save('book', edited);
    expect((await store.read('book')).project).toEqual(edited);
  });

  it('serializes overlapping writes so the latest draft wins', async () => {
    await store.save('book', seedProject, true);
    await Promise.all(Array.from({ length: 8 }, (_, index) => store.save('book', { ...seedProject, title: `Draft ${index}` })));
    expect((await store.list()).projects[0].project.title).toBe('Draft 7');
  });

  it('accepts exactly one of many simultaneous saves and creations from separate processes', async () => {
    const processes = Array.from({ length: 6 }, () => new ProjectStore(database.connect));
    const created = await Promise.allSettled(processes.map(other => other.save('book', seedProject, true)));
    expect(created.filter(outcome => outcome.status === 'fulfilled')).toHaveLength(1);
    const { revision } = await store.read('book');
    const saved = await Promise.allSettled(processes.map((other, index) => other.save('book', { ...seedProject, title: `Process ${index}` }, false, revision)));
    expect(saved.filter(outcome => outcome.status === 'fulfilled')).toHaveLength(1);
    for (const outcome of saved) if (outcome.status === 'rejected') expect(outcome.reason).toBeInstanceOf(RevisionConflict);
  });

  it('rolls back the whole save when one record cannot be stored', async () => {
    const revision = await store.save('book', seedProject, true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const broken = structuredClone(seedProject);
    broken.title = 'Half saved'; broken.scenes[0].html = '<p>Half saved</p>';
    broken.scenes.push({ ...broken.scenes[0], id: 'x'.repeat(300) });
    await expect(store.save('book', broken, false, revision, true)).rejects.toThrow(/too large/);
    expect(await store.read('book')).toEqual({ project: seedProject, revision });
    expect(await store.listHistory()).toEqual([]);
  });

  it('never overwrites an existing book when creating or a damaged book when saving', async () => {
    await store.save('book', seedProject, true);
    await expect(store.save('book', newBook('Other', ''), true)).rejects.toMatchObject({ status: 409 });
    await store.save('broken', seedProject, true);
    await database.admin.query("DELETE FROM scenes WHERE book_id = 'broken'");
    await expect(store.save('broken', seedProject)).rejects.toThrow(/damaged/);
    const library = await store.list();
    expect(library.warning).toMatch(/1 book/);
    expect(library.projects).toEqual([{ id: 'book', project: seedProject, revision: expect.any(String) }]);
  });

  it('detects edits made directly in SQL as a revision conflict', async () => {
    const revision = await store.save('book', seedProject, true);
    await database.admin.query("UPDATE scenes SET title = 'Edited in SQL' WHERE book_id = 'book' LIMIT 1");
    await expect(store.save('book', seedProject, false, revision)).rejects.toBeInstanceOf(RevisionConflict);
  });

  it('does not silently recreate deleted books or accept unsafe identifiers', async () => {
    await expect(store.save('missing', seedProject)).rejects.toMatchObject({ status: 404 });
    for (const id of ['../escape', '/tmp/escape', '%2e%2e', 'a/b', '.hidden', "x' OR '1'='1"]) {
      await expect(store.save(id, seedProject, true)).rejects.toThrow(/Invalid/);
    }
    expect((await store.list()).projects).toEqual([]);
  });

  it('deletes a book with everything in it and nothing else', async () => {
    const original = await store.save('doomed', seedProject, true);
    const revision = await store.save('doomed', { ...seedProject, title: 'Edited' }, false, original, true);
    const kept = await store.save('kept', seedProject, true);
    await store.save('kept', { ...seedProject, title: 'Kept' }, false, kept, true);
    const shared = await store.saveTemplates([starterTemplates[0]], (await store.readTemplates()).revision);

    await expect(store.delete('doomed', original)).rejects.toBeInstanceOf(RevisionConflict);
    expect((await store.read('doomed')).revision).toBe(revision);
    await store.delete('doomed', revision);

    await expect(store.delete('doomed', revision)).rejects.toMatchObject({ status: 404 });
    await expect(store.save('doomed', seedProject, false, revision)).rejects.toMatchObject({ status: 404 });
    for (const [table, column] of [['books', 'id'], ['scenes', 'book_id'], ['articles', 'book_id'], ['article_templates', 'book_id'], ['book_history', 'book_id']]) {
      expect(await database.admin.query(`SELECT DISTINCT ${column} AS id FROM ${table}`)).toEqual([{ id: 'kept' }]);
    }
    expect((await store.readTemplates()).revision).toBe(shared);
    // The ID is free again, without the deleted book's earlier versions.
    await store.save('doomed', newBook('Another', ''), true);
    expect((await store.listHistory()).map(version => version.id)).toEqual(['kept']);
  });

  it('does not let one user delete another user’s book', async () => {
    const revision = await store.save('mine', seedProject, true);
    await database.admin.query("INSERT INTO users (id, name) VALUES ('second', 'Second author')");
    await expect(new ProjectStore(database.connect, undefined, 'second').delete('mine', revision)).rejects.toMatchObject({ status: 404 });
    expect((await store.read('mine')).revision).toBe(revision);
  });

  it('keeps an edit that another process saved just before a deletion', async () => {
    const revision = await store.save('book', seedProject, true);
    const other = new ProjectStore(database.connect);
    const [edit, deletion] = await Promise.allSettled([other.save('book', { ...seedProject, title: 'Edited' }, false, revision), store.delete('book', revision)]);
    expect([edit.status, deletion.status].sort()).toEqual(['fulfilled', 'rejected']);
    expect((await store.list()).projects.map(book => book.project.title)).toEqual(edit.status === 'fulfilled' ? ['Edited'] : []);
  });

  it('reports a library as emptied only once its last book was deleted in the app', async () => {
    expect(await store.list()).not.toHaveProperty('emptied');
    // A database from before deletion was recorded.
    await database.admin.query('ALTER TABLE users DROP COLUMN last_book_deleted_at');
    const upgraded = new ProjectStore(database.connect, 'projects-that-do-not-exist');
    const first = await upgraded.save('first', seedProject, true);
    const second = await upgraded.save('second', seedProject, true);
    await upgraded.delete('first', first);
    expect(await upgraded.list()).not.toHaveProperty('emptied');
    await upgraded.delete('second', second);
    expect(await upgraded.list()).toEqual({ projects: [], emptied: true });
  });

  it('deletes over HTTP only with the current revision and from this app', async () => {
    const middleware = projectMiddleware(store);
    const revision = await store.save('book', seedProject, true);
    expect((await send(middleware, 'DELETE', '/api/projects/book')).status).toBe(428);
    expect((await send(middleware, 'DELETE', '/api/projects/book', '', { 'if-match': '0'.repeat(64) })).status).toBe(409);
    expect((await send(middleware, 'DELETE', '/api/projects/book', '', { 'if-match': revision, origin: 'http://elsewhere.test' })).status).toBe(403);
    expect((await send(middleware, 'DELETE', '/api/projects/..%2fbook', '', { 'if-match': revision })).status).toBe(400);
    expect((await send(middleware, 'DELETE', '/api/templates', '', { 'if-match': revision })).status).toBe(405);
    expect((await store.read('book')).revision).toBe(revision);
    expect(await send(middleware, 'DELETE', '/api/projects/book', '', { 'if-match': revision })).toEqual({ status: 200, body: { ok: true } });
    expect((await send(middleware, 'DELETE', '/api/projects/book', '', { 'if-match': revision })).status).toBe(404);
  });

  it('stores templates for every book separately from any book', async () => {
    const empty = await store.readTemplates();
    expect(empty.templates).toEqual([]);
    const technology = { ...starterTemplates[0], id: 'tech', name: 'Technology', futureField: null } as ArticleTemplate;
    const place = { ...starterTemplates[1], id: 'Tech', name: 'Place' };
    const book = await store.save('book', seedProject, true);
    const revision = await store.saveTemplates([technology, place], empty.revision);
    expect(await store.readTemplates()).toStrictEqual({ templates: [technology, place], revision });
    expect((await store.read('book')).revision).toBe(book);
    const next = await store.saveTemplates([place, { ...technology, facts: [] }], revision);
    expect((await store.readTemplates()).templates.map(template => [template.id, template.facts.length])).toEqual([['Tech', 3], ['tech', 0]]);
    await database.admin.query("DELETE FROM books WHERE id = 'book'");
    expect((await store.readTemplates()).revision).toBe(next);
    await store.saveTemplates([], next);
    expect(await store.readTemplates()).toEqual(empty);
  });

  it('adds shared-template storage to a database created before it existed', async () => {
    await store.save('book', seedProject, true);
    await database.admin.query('DROP TABLE user_templates');
    const upgraded = new ProjectStore(database.connect);
    expect((await upgraded.readTemplates()).templates).toEqual([]);
    expect((await upgraded.read('book')).project).toEqual(seedProject);
  });

  it('keeps each user’s books, templates and history apart', async () => {
    await store.list();
    await database.admin.query("INSERT INTO users (id, name) VALUES ('second', 'Second author')");
    const second = new ProjectStore(database.connect, undefined, 'second');
    const revision = await store.save('mine', seedProject, true);
    await store.save('mine', { ...seedProject, title: 'Edited' }, false, revision, true);
    await store.saveTemplates([starterTemplates[0]], (await store.readTemplates()).revision);

    expect((await second.list()).projects).toEqual([]);
    expect((await second.readTemplates()).templates).toEqual([]);
    expect(await second.listHistory()).toEqual([]);
    await expect(second.read('mine')).rejects.toMatchObject({ status: 404 });
    await expect(second.readHistory('mine', revision)).rejects.toMatchObject({ status: 404 });
    await expect(second.save('mine', newBook('Taken over', ''))).rejects.toMatchObject({ status: 404 });
    // IDs are unique across users, so the app moves on to the next number.
    await expect(second.save('mine', newBook('Same ID', ''), true)).rejects.toMatchObject({ status: 409 });

    // Both can share a template with the same ID, and emptying one list leaves the other.
    const shared = await second.saveTemplates([{ ...starterTemplates[0], name: 'Theirs' }], (await second.readTemplates()).revision);
    expect((await store.readTemplates()).templates).toEqual([starterTemplates[0]]);
    await second.saveTemplates([], shared);
    expect((await store.readTemplates()).templates).toEqual([starterTemplates[0]]);
    expect((await store.list()).projects.map(book => [book.id, book.project.title])).toEqual([['mine', 'Edited']]);
    await expect(database.admin.query("DELETE FROM users WHERE id = 'local'")).rejects.toMatchObject({ code: 'ER_ROW_IS_REFERENCED_2' });
  });

  it('gives everything in a database from before users to the local user, once', async () => {
    const revision = await store.save('book', seedProject, true);
    await store.save('book', { ...seedProject, title: 'Edited' }, false, revision, true);
    await store.saveTemplates(starterTemplates, (await store.readTemplates()).revision);
    const before = [await store.list(), await store.readTemplates(), await store.listHistory()];
    // Return the tables to their earlier shape.
    await database.admin.query('ALTER TABLE books DROP FOREIGN KEY books_ibfk_1, DROP KEY user_id, DROP COLUMN user_id');
    await database.admin.query('ALTER TABLE user_templates DROP FOREIGN KEY user_templates_ibfk_1, DROP PRIMARY KEY, DROP COLUMN user_id, ADD PRIMARY KEY (id)');
    await database.admin.query('ALTER TABLE book_history DROP FOREIGN KEY book_history_ibfk_1, DROP PRIMARY KEY, DROP COLUMN user_id, ADD PRIMARY KEY (book_id, revision)');
    await database.admin.query('DROP TABLE users');

    // The app and MCP can both start on the old database at the same moment.
    await Promise.all([1, 2, 3, 4].map(() => new ProjectStore(database.connect).list()));
    const upgraded = new ProjectStore(database.connect);
    expect([await upgraded.list(), await upgraded.readTemplates(), await upgraded.listHistory()]).toEqual(before);
    for (const table of ['books', 'user_templates', 'book_history']) {
      expect(await database.admin.query(`SELECT DISTINCT user_id FROM ${table}`)).toEqual([{ user_id: 'local' }]);
    }
    const [{ 'Create Table': definition }] = await database.admin.query('SHOW CREATE TABLE user_templates');
    expect(definition).toContain('PRIMARY KEY (`user_id`,`id`)');
    expect(definition).toContain('REFERENCES `users`');
  });

  it('refuses a stale template save so another tab’s template is not lost', async () => {
    const { revision } = await store.readTemplates();
    const kept = await store.saveTemplates([starterTemplates[0]], revision);
    await expect(store.saveTemplates([starterTemplates[1]], revision)).rejects.toBeInstanceOf(TemplateConflict);
    const tabs = [1, 2, 3, 4].map(() => new ProjectStore(database.connect));
    const outcomes = await Promise.allSettled(tabs.map((tab, index) => tab.saveTemplates([starterTemplates[0], { ...starterTemplates[1], name: `Tab ${index}` }], kept)));
    expect(outcomes.filter(outcome => outcome.status === 'fulfilled')).toHaveLength(1);
    expect((await store.readTemplates()).templates).toHaveLength(2);
  });

  it('validates shared templates at the HTTP boundary', async () => {
    const middleware = projectMiddleware(store);
    const { body } = await send(middleware, 'GET', '/api/templates');
    const put = (value: string, headers: Record<string, string> = { 'if-match': body.revision }) => send(middleware, 'PUT', '/api/templates', value, headers);
    const json = JSON.stringify([starterTemplates[0]]);
    expect((await put(json, {})).status).toBe(428);
    expect((await put(json, { 'if-match': body.revision, origin: 'https://unrelated.example' })).status).toBe(403);
    for (const invalid of ['{broken', 'null', '[{"id":"x"}]', JSON.stringify([starterTemplates[0], starterTemplates[0]])]) expect((await put(invalid)).status).toBe(400);
    expect((await send(middleware, 'POST', '/api/templates', json)).status).toBe(405);
    const saved = await put(json);
    expect(saved.status).toBe(200);
    expect((await put('[]')).status).toBe(409);
    expect((await send(middleware, 'GET', '/api/templates')).body).toEqual({ templates: [starterTemplates[0]], revision: saved.body.revision });
  });

  it('enforces JSON validation and same-origin writes at the HTTP boundary', async () => {
    const middleware = projectMiddleware(store);
    const request = (method: string, url: string, body: string, headers?: Record<string, string>) => send(middleware, method, url, body, headers);
    const json = JSON.stringify(newBook('A book', ''));
    expect((await request('POST', '/api/projects/book', json, { origin: 'https://unrelated.example' })).status).toBe(403);
    expect((await request('POST', '/api/projects/book', json, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await request('POST', '/api/projects/book', 'null')).status).toBe(400);
    expect((await request('POST', '/api/projects/../outside', json)).status).toBe(400);
    expect((await request('POST', '/api/projects/book', json, { origin: 'http://127.0.0.1:5173' })).status).toBe(200);
    expect((await request('GET', '/api/projects', '')).body.projects).toHaveLength(1);
    const saved = (await request('GET', '/api/projects/book', '')).body;
    expect((await request('POST', '/api/projects/book', json)).status).toBe(409);
    expect((await request('GET', '/api/projects/missing', '')).status).toBe(404);
    expect((await request('PUT', '/api/projects/book', json)).status).toBe(428);
    const changed = JSON.stringify({ ...JSON.parse(json), subtitle: 'Changed by another editor' });
    expect((await request('PUT', '/api/projects/book', changed, { 'if-match': saved.revision })).status).toBe(200);
    expect((await request('PUT', '/api/projects/book', json, { 'if-match': saved.revision })).status).toBe(409);
    expect((await request('GET', '/api/projects/book', '')).body.project.subtitle).toBe('Changed by another editor');
  });
});

it('explains an unreachable database to the browser', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const store = new ProjectStore(connector(() => ({ host: '127.0.0.1', port: 1, user: 'loredna', password: 'secret-password', database: 'loredna' })));
  const response = await send(projectMiddleware(store), 'GET', '/api/projects');
  expect(response.status).toBe(503);
  expect(response.body.error).toMatch(/Check that MariaDB is running/);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('secret-password');
  await expect(store.read('book')).rejects.toBeInstanceOf(BookError);
  vi.restoreAllMocks();
});

describe('book library migration and recovery', () => {
  let stored: Map<string, string>;
  let files: Map<string, unknown>;
  let emptied: boolean;
  beforeEach(() => {
    stored = new Map(); files = new Map(); emptied = false;
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => { stored.set(key, value); },
      removeItem: (key: string) => { stored.delete(key); },
    });
    vi.stubGlobal('fetch', vi.fn(async (url: string, options?: RequestInit) => {
      if (url === '/api/projects') return Response.json({ emptied: emptied && !files.size, projects: [...files].map(([id, project]) => ({ id, project, revision: revisionOf(JSON.stringify(project)) })) });
      const id = url.split('/').at(-1)!;
      if (options?.method === 'DELETE') {
        if (!files.has(id)) return Response.json({ error: 'Book not found.' }, { status: 404 });
        if ((options.headers as Record<string, string>)['If-Match'] !== revisionOf(JSON.stringify(files.get(id)))) return Response.json({ error: 'This book changed' }, { status: 409 });
        files.delete(id); emptied = true;
        return Response.json({ ok: true });
      }
      if (options?.method === 'POST' && files.has(id)) return Response.json({ error: 'Exists' }, { status: 409 });
      files.set(id, JSON.parse(options?.body as string));
      return Response.json({ ok: true, revision: revisionOf(options?.body as string) });
    }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('migrates the existing browser project exactly once without a duplicate sample or removing the old backup', async () => {
    const edited = { ...seedProject, title: 'My saved manuscript' };
    stored.set('storykeeper-project-v1', JSON.stringify(edited));
    const [first, simultaneous] = await Promise.all([loadBooks(), loadBooks()]);
    expect(first.books).toHaveLength(1);
    expect(simultaneous.books).toHaveLength(1);
    expect(first.books[0].project).toEqual(edited);
    expect((await loadBooks()).books).toHaveLength(1);
    expect(files.size).toBe(1);
    expect(stored.get('storykeeper-project-v1')).toBe(JSON.stringify(edited));
  });

  it('remembers the selected book, tolerates a removed selection, and seeds an empty library', async () => {
    const initial = await loadBooks();
    expect(initial.books).toHaveLength(1);
    const id = await createBook(newBook('A different book', ''), initial.books.map(book => book.id));
    rememberBook(id);
    expect((await loadBooks()).activeId).toBe(id);
    files.delete(id);
    expect((await loadBooks()).activeId).toBe(initial.activeId);
  });

  it('shows the server explanation and creates nothing when the library cannot be opened', async () => {
    stored.set('storykeeper-project-v1', JSON.stringify(seedProject));
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'Run "npm run db:import"' }, { status: 409 }));
    await expect(loadBooks()).rejects.toThrow('npm run db:import');
    expect(files.size).toBe(0);
  });

  it('names books after their title and numbers repeated titles', async () => {
    const ids: string[] = [];
    for (let count = 0; count < 3; count++) ids.push(await createBook(newBook('Testing Story', ''), ids));
    expect(ids).toEqual(['testing-story', 'testing-story-1', 'testing-story-2']);
    expect(await createBook(newBook('Testing story 1', ''), ids)).toBe('testing-story-1-1');
  });

  it('starts a new book at chapter-1', () => {
    expect(newBook('Any', '').scenes.map(scene => [scene.id, scene.chapter])).toEqual([['chapter-1', 1]]);
  });

  it('makes a valid readable ID from any title', () => {
    const id = (title: string) => bookId(title, () => false);
    expect(id("The Ferryman’s Café: Part II!")).toBe('the-ferrymans-cafe-part-ii');
    expect(id('灰の本')).toBe('book');
    expect(id(`${'a'.repeat(69)} long title`)).toBe('a'.repeat(69));
    for (const title of ['-- Dash --', '...', 'x'.repeat(500)]) expect(validBookId(id(title))).toBe(true);
  });

  it('skips an ID taken by another tab without replacing that book', async () => {
    const other = newBook('Shared title', 'From another tab');
    files.set('shared-title', other);
    expect(await createBook(newBook('Shared title', ''), [])).toBe('shared-title-1');
    expect(files.get('shared-title')).toEqual(other);
  });

  it('does not reuse an ID that still has an unsaved draft from a deleted book', async () => {
    const draft = newBook('Lost', 'Unsaved work');
    cacheDraft('lost', draft);
    expect(await createBook(newBook('Lost', ''), [])).toBe('lost-1');
    expect(readDraft('lost')).toEqual(draft);
  });

  it('reports a failed creation instead of trying more IDs', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'Database down' }, { status: 503 }));
    await expect(createBook(newBook('New', ''), [])).rejects.toThrow('Database down');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('deletes a book along with everything this browser kept for it', async () => {
    const id = await createBook(newBook('Doomed', ''), []);
    const other = await createBook(newBook('Kept', ''), [id]);
    for (const book of [id, other]) {
      cacheDraft(book, newBook('Draft', ''));
      stored.set(`loredna-workspace:${book}`, '{}'); stored.set(`loredna-bible-nav:${book}`, '{}');
    }
    rememberBook(id);
    await deleteBook(id);
    expect([...files.keys()]).toEqual([other]);
    expect([...stored.keys()].sort()).toEqual([`loredna-bible-nav:${other}`, `loredna-workspace:${other}`, `storykeeper-book-draft-v1:${other}`]);
    expect(await createBook(newBook('Doomed', ''), [other])).toBe(id);
  });

  it('leaves the library empty after the last book is deleted, even one moved from browser storage', async () => {
    stored.set('storykeeper-project-v1', JSON.stringify({ ...seedProject, title: 'My saved manuscript' }));
    const { activeId } = await loadBooks();
    await deleteBook(activeId);
    expect(await loadBooks()).toEqual({ books: [], activeId: '', warning: undefined });
    expect(files.size).toBe(0);
  });

  it('waits for a save in progress before deleting', async () => {
    const id = await createBook(newBook('Doomed', ''), []);
    const save = persistBook(id, newBook('Doomed, edited', ''));
    await deleteBook(id);
    await save;
    expect(files.size).toBe(0);
  });

  it('keeps the book and its draft when deletion fails, and accepts one that is already gone', async () => {
    const id = await createBook(newBook('Doomed', ''), []);
    cacheDraft(id, newBook('Draft', ''));
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(deleteBook(id)).rejects.toThrow('could not be deleted');
    files.set(id, newBook('Changed elsewhere', ''));
    await expect(deleteBook(id)).rejects.toThrow('This book changed');
    expect(readDraft(id)?.title).toBe('Draft');
    files.delete(id);
    await deleteBook(id);
    expect(readDraft(id)).toBeNull();
  });

  it('preserves corrupt legacy data while making the sample available with a warning', async () => {
    stored.set('storykeeper-project-v1', '{broken');
    const result = await loadBooks();
    expect(result.warning).toMatch(/left untouched/);
    expect(result.books[0].project).toEqual(seedProject);
    expect(stored.get('storykeeper-project-v1')).toBe('{broken');
  });

  it('keeps recovery drafts isolated and does not clear newer edits after an older save', async () => {
    const older = newBook('A', '');
    const newer = { ...older, subtitle: 'Edited again' };
    await persistBook('a', older, true);
    cacheDraft('a', newer); cacheDraft('b', newBook('B', ''));
    await persistBook('a', older);
    expect(readDraft('a')).toEqual(newer);
    await persistBook('a', newer);
    expect(readDraft('a')).toBeNull();
    expect(readDraft('b')?.title).toBe('B');
  });

  it('preserves the draft when a save fails and succeeds on retry', async () => {
    const project = newBook('Unsaved', '');
    await persistBook('a', project, true);
    cacheDraft('a', project);
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'Database full' }, { status: 500 }));
    await expect(persistBook('a', project)).rejects.toThrow('Database full');
    expect(readDraft('a')).toEqual(project);
    await persistBook('a', project);
    expect(readDraft('a')).toBeNull();
  });

  it('retains an undone draft while a different version is still queued to save', async () => {
    const original = newBook('A', 'Original');
    const edited = { ...original, subtitle: 'Edited' };
    await persistBook('a', original, true);
    cacheDraft('a', original);
    let finishFirst!: (response: Response) => void;
    let finishSecond!: (response: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { finishSecond = resolve; }));
    const first = persistBook('a', original);
    const second = persistBook('a', edited);
    await vi.waitFor(() => expect(finishFirst).toBeTypeOf('function'));
    finishFirst(Response.json({ ok: true, revision: 'a'.repeat(64) }));
    await first;
    expect(readDraft('a')).toEqual(original);
    await vi.waitFor(() => expect(finishSecond).toBeTypeOf('function'));
    finishSecond(Response.json({ ok: true, revision: 'b'.repeat(64) }));
    await second;
    expect(readDraft('a')).toEqual(original);
  });

  it('keeps a recovery draft tied to its old revision after an external edit', async () => {
    const original = newBook('Recovery', 'Original');
    await persistBook('recovery', original, true);
    const draft = { ...original, subtitle: 'Unsaved browser edit' };
    cacheDraft('recovery', draft);
    const oldRevision = JSON.parse(stored.get('storykeeper-book-draft-v1:recovery')!).baseRevision;
    files.set('recovery', { ...original, subtitle: 'Saved by MCP' });
    await loadBooks();
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'Revision conflict' }, { status: 409 }));
    await expect(persistBook('recovery', draft)).rejects.toThrow('Revision conflict');
    const options = vi.mocked(fetch).mock.calls.at(-1)![1]!;
    expect((options.headers as Record<string, string>)['If-Match']).toBe(oldRevision);
    expect(readDraft('recovery')).toEqual(draft);
  });
});
