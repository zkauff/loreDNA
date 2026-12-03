import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ProjectFiles, projectMiddleware } from '../server/projects';
import { bookId, cacheDraft, loadBooks, newBook, persistBook, readDraft, rememberBook } from '../src/lib/projects';
import { seedProject } from '../src/data';
import { parseProjectJson } from '../src/lib/storage';

describe('separate JSON book files', () => {
  let directory: string;
  let files: ProjectFiles;
  beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'loredna-books-')); files = new ProjectFiles(directory); });
  afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

  it('saves and reopens independent books including an empty bible and separate templates', async () => {
    const fresh = newBook('The Lantern House', 'A novel');
    await files.save('first', seedProject, true);
    await files.save('second', fresh, true);
    fresh.scenes[0].html = '<p>A new beginning.</p>';
    fresh.templates = [];
    await files.save('second', fresh);
    const reopened = await new ProjectFiles(directory).list();
    expect(reopened.projects).toEqual([{ id: 'first', project: seedProject }, { id: 'second', project: fresh }]);
    expect(parseProjectJson(await readFile(join(directory, 'second.json'), 'utf8'))).toEqual(fresh);
  });

  it('serializes overlapping writes so the latest draft wins without temporary files left behind', async () => {
    await files.save('book', seedProject, true);
    await Promise.all(Array.from({ length: 8 }, (_, index) => files.save('book', { ...seedProject, title: `Draft ${index}` })));
    expect((await files.list()).projects[0].project.title).toBe('Draft 7');
    expect(await readdir(directory)).toEqual(['book.json']);
  });

  it('never overwrites an existing book when creating or a damaged file when saving', async () => {
    await files.save('book', seedProject, true);
    await expect(files.save('book', newBook('Other', ''), true)).rejects.toMatchObject({ code: 'EEXIST' });
    await writeFile(join(directory, 'broken.json'), '{unfinished');
    await expect(files.save('broken', seedProject)).rejects.toThrow(/damaged/);
    expect(await readFile(join(directory, 'broken.json'), 'utf8')).toBe('{unfinished');
    expect((await files.list()).warning).toMatch(/1 project file/);
    expect((await files.list()).projects).toEqual([{ id: 'book', project: seedProject }]);
  });

  it('does not silently recreate deleted projects or write outside the projects directory', async () => {
    await expect(files.save('missing', seedProject)).rejects.toMatchObject({ code: 'ENOENT' });
    for (const id of ['../escape', '/tmp/escape', '%2e%2e', 'a/b', '.hidden']) {
      await expect(files.save(id, seedProject, true)).rejects.toThrow(/Invalid/);
    }
    expect(await readdir(directory)).toEqual([]);
  });

  it('does not seed over damaged files or modify an empty library during discovery', async () => {
    expect((await files.list()).projects).toEqual([]);
    await writeFile(join(directory, 'damaged.json'), 'null');
    expect((await files.list()).projects).toEqual([]);
    expect(await readdir(directory)).toEqual(['damaged.json']);
  });

  it('enforces JSON validation and same-origin writes at the HTTP boundary', async () => {
    const middleware = projectMiddleware(directory);
    const request = async (method: string, url: string, body: string, headers: Record<string, string> = {}) => {
      const req = Object.assign(Readable.from([Buffer.from(body)]), { method, url, headers: { host: '127.0.0.1:5173', 'content-type': 'application/json', ...headers } });
      let status = 0, result = '';
      const res = { writeHead: (code: number) => { status = code; }, end: (value: string) => { result = value; } };
      await middleware(req as IncomingMessage, res as unknown as ServerResponse, () => {});
      return { status, body: JSON.parse(result) };
    };
    const json = JSON.stringify(newBook('A book', ''));
    expect((await request('POST', '/api/projects/book', json, { origin: 'https://unrelated.example' })).status).toBe(403);
    expect((await request('POST', '/api/projects/book', json, { 'content-type': 'text/plain' })).status).toBe(415);
    expect((await request('POST', '/api/projects/book', 'null')).status).toBe(400);
    expect((await request('POST', '/api/projects/../outside', json)).status).toBe(400);
    expect((await request('POST', '/api/projects/book', json, { origin: 'http://127.0.0.1:5173' })).status).toBe(200);
    expect((await request('GET', '/api/projects', '')).body.projects).toHaveLength(1);
  });
});

describe('book library migration and recovery', () => {
  let stored: Map<string, string>;
  let files: Map<string, unknown>;
  beforeEach(() => {
    stored = new Map(); files = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => { stored.set(key, value); },
      removeItem: (key: string) => { stored.delete(key); },
    });
    vi.stubGlobal('fetch', vi.fn(async (url: string, options?: RequestInit) => {
      if (url === '/api/projects') return Response.json({ projects: [...files].map(([id, project]) => ({ id, project })) });
      const id = url.split('/').at(-1)!;
      if (options?.method === 'POST' && files.has(id)) return Response.json({ error: 'Exists' }, { status: 409 });
      files.set(id, JSON.parse(options?.body as string));
      return Response.json({ ok: true });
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
    const id = bookId('A different book');
    await persistBook(id, newBook('A different book', ''), true);
    rememberBook(id);
    expect((await loadBooks()).activeId).toBe(id);
    files.delete(id);
    expect((await loadBooks()).activeId).toBe(initial.activeId);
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
    cacheDraft('a', newer); cacheDraft('b', newBook('B', ''));
    await persistBook('a', older);
    expect(readDraft('a')).toEqual(newer);
    await persistBook('a', newer);
    expect(readDraft('a')).toBeNull();
    expect(readDraft('b')?.title).toBe('B');
  });

  it('preserves the draft when a file save fails and succeeds on retry', async () => {
    const project = newBook('Unsaved', '');
    cacheDraft('a', project);
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: 'Disk full' }, { status: 500 }));
    await expect(persistBook('a', project)).rejects.toThrow('Disk full');
    expect(readDraft('a')).toEqual(project);
    await persistBook('a', project);
    expect(readDraft('a')).toBeNull();
  });

  it('retains an undone draft while a different version is still queued for disk', async () => {
    const original = newBook('A', 'Original');
    const edited = { ...original, subtitle: 'Edited' };
    cacheDraft('a', original);
    let finishFirst!: (response: Response) => void;
    let finishSecond!: (response: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => { finishFirst = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { finishSecond = resolve; }));
    const first = persistBook('a', original);
    const second = persistBook('a', edited);
    await vi.waitFor(() => expect(finishFirst).toBeTypeOf('function'));
    finishFirst(Response.json({ ok: true }));
    await first;
    expect(readDraft('a')).toEqual(original);
    await vi.waitFor(() => expect(finishSecond).toBeTypeOf('function'));
    finishSecond(Response.json({ ok: true }));
    await second;
    expect(readDraft('a')).toEqual(original);
  });
});
