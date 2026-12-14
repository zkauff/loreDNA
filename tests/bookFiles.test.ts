import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportBooks, importBooks } from '../server/bookFiles';
import { databaseConfig } from '../server/database';
import { ProjectStore } from '../server/projects';
import { starterTemplates } from '../src/lib/articles';
import { seedProject } from '../src/data';
import { createTestDatabase, hasDatabase, type TestDatabase } from './database';

let directory: string;
beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'loredna-books-')); });
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });

it('reads database settings from .env, with the process environment taking precedence', async () => {
  const path = join(directory, '.env');
  expect(databaseConfig(path, {})).toEqual({ host: '127.0.0.1', port: 3306, user: 'loredna', password: '', database: 'loredna' });
  await writeFile(path, 'OPENAI_API_KEY=x\nLOREDNA_DB_PORT=3310\nLOREDNA_DB_PASSWORD="p#ss"\nLOREDNA_DB_NAME=file\n');
  expect(databaseConfig(path, { LOREDNA_DB_NAME: 'shell' })).toEqual({ host: '127.0.0.1', port: 3310, user: 'loredna', password: 'p#ss', database: 'shell' });
});

describe.skipIf(!hasDatabase)('moving JSON books into and out of MariaDB', () => {
  let database: TestDatabase;
  let store: ProjectStore;
  beforeEach(async () => { database = await createTestDatabase(); store = new ProjectStore(database.connect); });
  afterEach(async () => { await database.drop(); });
  const book = (title: string) => `${JSON.stringify({ ...seedProject, title }, null, 2)}\n`;

  it('holds back an empty library until earlier book files are imported', async () => {
    const opened = new ProjectStore(database.connect, directory);
    expect((await opened.list()).projects).toEqual([]);
    await writeFile(join(directory, 'mine.json'), book('Mine'));
    await expect(opened.list()).rejects.toThrow(/npm run db:import/);
    await importBooks(store, directory);
    expect((await opened.list()).projects.map(({ project }) => project.title)).toEqual(['Mine']);
  });

  it('imports valid books and history, reports the rest, and never replaces a stored book or changes a file', async () => {
    const revision = 'a'.repeat(64);
    await mkdir(join(directory, '.history'));
    await writeFile(join(directory, 'README.md'), 'notes');
    await writeFile(join(directory, 'one.json'), book('One'));
    await writeFile(join(directory, 'broken.json'), '{unfinished');
    await writeFile(join(directory, 'bad name.json'), book('Bad name'));
    await symlink(join(directory, 'one.json'), join(directory, 'linked.json'));
    await writeFile(join(directory, '.history', `one-${revision}.json`), book('Earlier'));
    const first = await importBooks(store, directory);
    expect(first).toMatchObject({ books: ['one'], versions: 1, kept: [] });
    expect(first.failed.map(failure => failure.split(':')[0])).toEqual(['bad name.json', 'broken.json', 'linked.json']);
    expect(JSON.parse(await store.readHistory('one', revision)).title).toBe('Earlier');
    expect((await importBooks(store, directory)).kept).toEqual(['one (identical)']);

    await store.save('one', { ...seedProject, title: 'Edited since' });
    expect((await importBooks(store, directory)).kept).toEqual(['one (the database copy is different)']);
    expect((await store.read('one')).project.title).toBe('Edited since');
    expect(await readFile(join(directory, 'one.json'), 'utf8')).toBe(book('One'));
  });

  it('exports a folder that restores the same books and history in a new database', async () => {
    const revision = await store.save('one', seedProject, true);
    await store.save('one', { ...seedProject, title: 'Second version' }, false, revision, true);
    // A book can share a name with the template file.
    await store.save('user-templates', seedProject, true);
    await store.saveTemplates(starterTemplates, (await store.readTemplates()).revision);
    const target = join(directory, 'export');
    expect(await exportBooks(store, target)).toMatchObject({ books: ['one', 'user-templates'], versions: 1, templates: 2, failed: [] });
    await expect(exportBooks(store, target)).rejects.toMatchObject({ code: 'EEXIST' });
    const other = await createTestDatabase();
    try {
      const restored = new ProjectStore(other.connect);
      const edited = { ...starterTemplates[0], name: 'Edited here' };
      await restored.saveTemplates([edited], (await restored.readTemplates()).revision);
      expect(await importBooks(restored, target)).toMatchObject({ templates: 1, failed: [] });
      expect((await restored.readTemplates()).templates).toEqual([edited, starterTemplates[1]]);
      expect(await restored.list()).toEqual(await store.list());
      expect(await restored.listHistory()).toEqual(await store.listHistory());
    } finally { await other.drop(); }
  });
});
