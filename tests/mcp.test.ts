import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createLoreDnaServer, replaceTextRun } from '../server/mcp';
import { ProjectStore, RevisionConflict } from '../server/projects';
import { starterTemplates } from '../src/lib/articles';
import { seedProject } from '../src/data';
import { createTestDatabase, hasDatabase, type TestDatabase } from './database';

describe.skipIf(!hasDatabase)('Storyforge MCP book integration', () => {
  let database: TestDatabase;
  let store: ProjectStore;
  let client: Client;
  let server: ReturnType<typeof createLoreDnaServer>;
  beforeEach(async () => {
    database = await createTestDatabase();
    store = new ProjectStore(database.connect);
    await store.save('sample', structuredClone(seedProject), true);
    await store.save('other', { ...structuredClone(seedProject), title: 'Other book' }, true);
    server = createLoreDnaServer(store);
    client = new Client({ name: 'integration-test', version: '1.0.0' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a); await client.connect(b);
  });
  afterEach(async () => { await client.close(); await server.close(); await database.drop(); });
  async function call(name: string, args: Record<string, unknown> = {}) {
    const response = await client.callTool({ name, arguments: args });
    return { error: response.isError, data: response.structuredContent as any };
  }
  it('discovers tools and scoped, paginated records without a read changing books', async () => {
    const before = await store.read('sample');
    const tools = (await client.listTools()).tools;
    expect(tools).toHaveLength(10);
    expect(tools.find(t => t.name === 'loredna_search')?.annotations?.readOnlyHint).toBe(true);
    expect((await call('loredna_list_books')).data.books).toHaveLength(2);
    const book = (await call('loredna_get_book', { book_id: 'sample' })).data;
    expect(book.scenes[0].html).toBeUndefined();
    await store.saveTemplates([{ ...starterTemplates[0], id: 'tech', name: 'Technology', kind: 'Technology' }], (await store.readTemplates()).revision);
    expect((await call('loredna_get_book', { book_id: 'sample' })).data.templates.map((t: any) => [t.name, t.scope])).toEqual([['Character', 'book'], ['Location', 'book'], ['Technology', 'user']]);
    const scene = await call('loredna_read_scene', { book_id: 'sample', scene_id: book.scenes[0].id, limit: 20 });
    expect(scene.data.html).toBe(seedProject.scenes[0].html.slice(0, 20));
    expect(scene.data.next_offset).toBe(20);
    expect((await call('loredna_search', { book_id: 'sample', query: 'Mara', limit: 1 })).data.results).toHaveLength(1);
    expect((await call('loredna_get_book', { book_id: '../outside' })).error).toBe(true);
    expect(await store.read('sample')).toEqual(before);
  });
  it('creates drafts, protects canon promotion, patches only specified fields and backs up the old book', async () => {
    const original = await store.read('sample');
    const other = await store.read('other');
    const article = { name: 'Lantern', kind: 'Artifact', subtitle: '', summary: 'A proposed artifact', aliases: [], body: ['Some notes'], facts: [], relatedIds: [], color: '#667788' };
    const created = await call('loredna_create_article', { book_id: 'sample', expected_revision: original.revision, article });
    expect(created.error).not.toBe(true);
    const article_id = created.data.article_id;
    expect(article_id).toBe('lantern');
    const expected_revision = created.data.revision;
    expect((await call('loredna_read_article', { book_id: 'sample', article_id })).data.article.status).toBe('draft');
    expect((await call('loredna_update_article', { book_id: 'sample', article_id, expected_revision, changes: { status: 'canon' } })).error).toBe(true);
    const changed = await call('loredna_update_article', { book_id: 'sample', article_id, expected_revision, changes: { status: 'canon', summary: 'Approved artifact' }, canon_approval: 'Author explicitly approved this artifact in this session.' });
    expect(changed.data.verified).toBe(true);
    const reread = (await store.read('sample')).project.articles.find(a => a.id === article_id)!;
    expect(reread.body).toEqual(['Some notes']); expect(reread.status).toBe('canon');
    expect(await store.listHistory()).toContainEqual({ id: 'sample', revision: original.revision });
    expect(JSON.parse(await store.readHistory('sample', original.revision))).toEqual(original.project);
    expect(await store.read('other')).toEqual(other);
  });
  it('rejects stale changes from separate processes and leaves exactly one winner', async () => {
    const { project, revision } = await store.read('sample');
    const separate = new ProjectStore(database.connect);
    const outcomes = await Promise.allSettled([
      store.save('sample', { ...project, subtitle: 'Browser' }, false, revision),
      separate.save('sample', { ...project, subtitle: 'MCP' }, false, revision),
    ]);
    expect(outcomes.filter(o => o.status === 'fulfilled')).toHaveLength(1);
    expect((outcomes.find(o => o.status === 'rejected') as PromiseRejectedResult).reason).toBeInstanceOf(RevisionConflict);
    expect((await call('loredna_append_checkpoint', { book_id: 'sample', expected_revision: revision, summary: 'Stale note', sources: [] })).data.conflict).toBe(true);
    expect((await store.read('sample')).project.articles.some(a => a.id === 'storyforge-session-log')).toBe(false);
  });
  it('persists organization through MCP and refuses hierarchy cycles without writing', async () => {
    const original = await store.read('sample');
    const parent = original.project.articles[0];
    const child = { name: 'Recovery notes', kind: 'Notes', subtitle: '', summary: '', aliases: [], body: ['Original prose'], facts: [], relatedIds: [parent.id], color: '#667788', parentId: parent.id, tags: [' Oberon ', '#oberon'], pinned: true };
    const created = await call('loredna_create_article', { book_id: 'sample', expected_revision: original.revision, article: child });
    expect(created.error).not.toBe(true);
    const id = created.data.article_id;
    const index = (await call('loredna_get_book', { book_id: 'sample' })).data;
    expect(index.articles.find((a: any) => a.id === id)).toMatchObject({ parentId: parent.id, tags: ['Oberon'], pinned: true });
    expect((await call('loredna_search', { book_id: 'sample', query: 'Oberon' })).data.results.some((a: any) => a.id === id)).toBe(true);
    const saved = await store.read('sample');
    const cycle = await call('loredna_update_article', { book_id: 'sample', article_id: parent.id, expected_revision: created.data.revision, changes: { parentId: id } });
    expect(cycle.error).toBe(true);
    expect(await store.read('sample')).toEqual(saved);
    const orphan = await call('loredna_update_article', { book_id: 'sample', article_id: id, expected_revision: created.data.revision, changes: { parentId: 'other-book-page' } });
    expect(orphan.error).toBe(true);
    expect(await store.read('sample')).toEqual(saved);
    const edited = await call('loredna_update_article', { book_id: 'sample', article_id: id, expected_revision: created.data.revision, changes: { summary: 'Updated detail' } });
    expect(edited.data.verified).toBe(true);
    const reread = (await store.read('sample')).project.articles.find(a => a.id === id)!;
    expect(reread).toMatchObject({ parentId: parent.id, tags: ['Oberon'], pinned: true, relatedIds: [parent.id], body: ['Original prose'] });
    const rooted = await call('loredna_update_article', { book_id: 'sample', article_id: id, expected_revision: edited.data.revision, changes: { parentId: null, tags: [], pinned: false } });
    expect(rooted.data.verified).toBe(true);
    expect((await store.read('sample')).project.articles.find(a => a.id === id)).toMatchObject({ parentId: null, tags: [], pinned: false });
  });
  it('writes a verified checkpoint and a narrow scene edit through the MCP protocol', async () => {
    const { project, revision } = await store.read('sample');
    const scene = project.scenes[0];
    scene.html = '<p><strong>Mara &amp; Iven</strong> waited.</p>';
    const current = await store.save('sample', project, false, revision);
    const edited = await call('loredna_replace_scene_text', { book_id: 'sample', expected_revision: current, scene_id: scene.id, before: 'Mara & Iven', after: 'Mara <alone>' });
    expect(edited.data.verified).toBe(true);
    expect((await store.read('sample')).project.scenes[0].html).toBe('<p><strong>Mara &lt;alone&gt;</strong> waited.</p>');
    const checkpoint = await call('loredna_append_checkpoint', { book_id: 'sample', expected_revision: edited.data.revision, summary: 'Author approved the narrow scene edit. Next: resolve timing.', sources: [scene.id] });
    expect(checkpoint.data.entries).toBe(1);
    expect((await store.read('sample')).project.articles.find(a => a.id === 'storyforge-session-log')?.status).toBe('draft');
  });
  it('reports missing books and an unreachable database without exposing story text', async () => {
    expect((await call('loredna_get_book', { book_id: 'missing' })).data.error).toBe('Book not found.');
    await database.admin.query('DROP TABLE article_templates');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await call('loredna_list_books');
    expect(failed.error).toBe(true);
    expect(failed.data.error).toMatch(/Check that MariaDB is running/);
    vi.restoreAllMocks();
  });
});

it('preserves formatting, spacing and links, rejects ambiguous edits, and escapes new markup', () => {
  expect(replaceTextRun('<p>  Hello <em>world</em>!</p>', 'Hello', '<Hello>')).toBe('<p>  &lt;Hello&gt; <em>world</em>!</p>');
  expect(() => replaceTextRun('<p>same same</p>', 'same', 'other')).toThrow(/exactly once/);
  expect(() => replaceTextRun('<p>Hello <em>world</em></p>', 'Hello world', 'new')).toThrow(/exactly once/);
  expect(() => replaceTextRun('<a title="Mara">Iven</a>', 'Mara', 'Mira')).toThrow(/exactly once/);
  expect(() => replaceTextRun('<a title="a > Mara">Iven</a><!-- > Mara -->', 'Mara', 'Mira')).toThrow(/exactly once/);
  expect(replaceTextRun('<p>  Hello  \n\n\nworld </p>', 'world', 'river')).toBe('<p>  Hello  \n\n\nriver </p>');
});
