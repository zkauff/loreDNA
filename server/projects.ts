import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { parseProjectJson } from '../src/lib/storage';
import type { Project } from '../src/types';

export const validBookId = (id: string) => /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(id);
const MAX_BYTES = 10_000_000;

export class ProjectFiles {
  private writes = new Map<string, Promise<void>>();
  constructor(private directory: string) {}

  async list(): Promise<{ projects: { id: string; project: Project }[]; warning?: string }> {
    await mkdir(this.directory, { recursive: true });
    const files = (await readdir(this.directory, { withFileTypes: true }))
      .filter(file => file.isFile() && file.name.endsWith('.json'));
    const projects: { id: string; project: Project }[] = [];
    let skipped = 0;
    for (const file of files.sort((a, b) => a.name.localeCompare(b.name))) {
      const id = file.name.slice(0, -5);
      if (!validBookId(id)) { skipped++; continue; }
      try {
        const project = parseProjectJson(await readFile(join(this.directory, file.name), 'utf8'));
        if (project) projects.push({ id, project });
        else skipped++;
      } catch { skipped++; }
    }
    return { projects, warning: skipped ? `${skipped} project file(s) could not be opened. Those files have been left untouched.` : undefined };
  }

  async save(id: string, project: Project, create = false): Promise<void> {
    if (!validBookId(id) || !parseProjectJson(JSON.stringify(project))) throw new Error('Invalid project.');
    const pending = (this.writes.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
      await mkdir(this.directory, { recursive: true });
      const path = join(this.directory, `${id}.json`);
      const contents = `${JSON.stringify(project, null, 2)}\n`;
      if (create) { await writeFile(path, contents, { flag: 'wx', mode: 0o600 }); return; }
      // Do not recreate a missing book or silently replace an invalid file.
      if (!parseProjectJson(await readFile(path, 'utf8'))) throw new Error('The project file is damaged. Import a backup as a new book.');
      const temporary = join(this.directory, `.${id}-${randomUUID()}.tmp`);
      try {
        await writeFile(temporary, contents, { flag: 'wx', mode: 0o600 });
        await rename(temporary, path);
      } finally { await unlink(temporary).catch(() => {}); }
    });
    this.writes.set(id, pending);
    try { await pending; }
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
      if (req.method !== 'PUT' && req.method !== 'POST') { reply(405, { error: 'Method not supported.' }); return; }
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
      await files.save(id, project, req.method === 'POST');
      reply(200, { ok: true });
    } catch (error) {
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
