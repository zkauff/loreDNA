import { constants } from 'node:fs';
import { mkdir, open, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isTemplateList, parseProjectJson } from '../src/lib/storage';
import { BookError, MAX_BYTES, projectRevision, validBookId, type ProjectStore } from './projects';

/** Dotted so it can never be mistaken for a book called "User Templates". */
const TEMPLATES_FILE = '.user-templates.json';

export interface TransferReport { books: string[]; versions: number; templates: number; kept: string[]; failed: string[] }

async function readBookFile(path: string): Promise<string> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error('not a regular file under 10 MB');
    return await file.readFile('utf8');
  } finally { await file.close(); }
}

/** Copies a folder of JSON books into the database. Never replaces a stored book or changes the files. */
export async function importBooks(store: ProjectStore, directory: string): Promise<TransferReport> {
  const report: TransferReport = { books: [], versions: 0, templates: 0, kept: [], failed: [] };
  const names = (await readdir(directory)).filter(name => name.endsWith('.json') && !name.startsWith('.')).sort();
  for (const name of names) {
    const id = name.slice(0, -5);
    let project;
    try {
      if (!validBookId(id)) throw new Error('use only letters, numbers, hyphens, or underscores in the filename');
      project = parseProjectJson(await readBookFile(join(directory, name)));
      if (!project) throw new Error('not a valid loreDNA book');
    } catch (error) { report.failed.push(`${name}: ${(error as Error).message}`); continue; }
    try { await store.save(id, project, true); report.books.push(id); }
    catch (error) {
      if (!(error instanceof BookError)) throw error;
      // Without a working database every remaining file would fail the same way.
      if (error.status === 503) throw error;
      if (error.status !== 409) { report.failed.push(`${name}: ${error.message}`); continue; }
      const stored = await store.read(id).catch(() => null);
      report.kept.push(stored?.revision === projectRevision(project) ? `${id} (identical)` : `${id} (the database copy is different)`);
    }
  }
  const history = await readdir(join(directory, '.history')).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  });
  for (const name of history.sort()) {
    const match = name.match(/^(.+)-([a-f0-9]{64})\.json$/);
    if (!match || !validBookId(match[1])) continue;
    try {
      const document = await readBookFile(join(directory, '.history', name));
      if (!parseProjectJson(document)) throw new Error('not a valid loreDNA book');
      await store.addHistory(match[1], match[2], document);
      report.versions++;
    } catch (error) {
      if (error instanceof BookError && error.status === 503) throw error;
      report.failed.push(`.history/${name}: ${(error as Error).message}`);
    }
  }
  try {
    const list: unknown = JSON.parse(await readBookFile(join(directory, TEMPLATES_FILE)));
    if (!isTemplateList(list)) throw new Error('not a valid template list');
    const { templates, revision } = await store.readTemplates();
    const added = list.filter(template => !templates.some(stored => stored.id === template.id));
    if (added.length) await store.saveTemplates([...templates, ...added], revision);
    report.templates = added.length;
  } catch (error) {
    if (error instanceof BookError && error.status === 503) throw error;
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') report.failed.push(`${TEMPLATES_FILE}: ${(error as Error).message}`);
  }
  return report;
}

/** Writes every book, earlier version and shared template as JSON, in the layout importBooks reads. Never overwrites a file. */
export async function exportBooks(store: ProjectStore, directory: string): Promise<TransferReport> {
  const report: TransferReport = { books: [], versions: 0, templates: 0, kept: [], failed: [] };
  const write = (path: string, document: string) => writeFile(path, `${JSON.stringify(JSON.parse(document), null, 2)}\n`, { flag: 'wx', mode: 0o600 });
  const { projects, warning } = await store.list();
  await mkdir(directory, { recursive: true, mode: 0o700 });
  for (const { id, project } of projects) { await write(join(directory, `${id}.json`), JSON.stringify(project)); report.books.push(id); }
  if (warning) report.failed.push(warning);
  const { templates } = await store.readTemplates();
  if (templates.length) await write(join(directory, TEMPLATES_FILE), JSON.stringify(templates));
  report.templates = templates.length;
  const history = await store.listHistory();
  if (history.length) await mkdir(join(directory, '.history'), { recursive: true, mode: 0o700 });
  for (const { id, revision } of history) {
    await write(join(directory, '.history', `${id}-${revision}.json`), await store.readHistory(id, revision));
    report.versions++;
  }
  return report;
}
