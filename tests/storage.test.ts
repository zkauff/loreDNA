import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearProject, loadProject, manuscriptAsText, parseProjectJson, saveProject } from '../src/lib/storage';
import { blankTemplate, createArticle, getTemplates, starterTemplates } from '../src/lib/articles';
import type { Project } from '../src/types';

const STORAGE_KEY = 'storykeeper-project-v1';
const seed: Project = {
  version: 1,
  title: 'The Archive',
  subtitle: 'A novel',
  scenes: [{
    id: 'scene-1', chapter: 1, title: 'A beginning', subtitle: 'The river',
    pov: 'Mara', location: 'Archive', storyTime: 'Day one',
    html: '<p>Mara &amp; I.</p><p>“Wait.”<br>She stopped.</p>',
  }],
  articles: [{
    id: 'mara', name: 'Mara', aliases: ['Captain'], kind: 'Character', subtitle: 'An archivist',
    summary: 'Keeper of stories', body: ['She knows the archive.'],
    facts: [{ label: 'Eyes', value: 'Blue' }], relatedIds: [], color: '#517262',
  }],
};

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { data.set(key, value); }),
    removeItem: vi.fn((key: string) => { data.delete(key); }),
  };
}

describe('local project persistence', () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    storage = memoryStorage();
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('returns an independent demo when no saved project exists', () => {
    const result = loadProject(seed);
    expect(result.warning).toBeUndefined();
    expect(result.project).toEqual(seed);
    result.project.scenes[0].html = '<p>Changed</p>';
    expect(seed.scenes[0].html).not.toContain('Changed');
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it('round-trips edits, article facts, and aliases', () => {
    const edited = structuredClone(seed);
    edited.scenes[0].html = '<p>A rewritten chapter.</p>';
    edited.articles[0].facts.push({ label: 'Knows', value: 'The secret' });
    edited.articles[0].aliases.push('Archivist');
    expect(saveProject(edited)).toBe(true);
    expect(loadProject(seed)).toEqual({ project: edited });
  });

  it('loads legacy projects without changing canon status or adding stored templates', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify(seed));
    const loaded = loadProject(seed);
    expect(loaded.warning).toBeUndefined();
    expect(loaded.project).toEqual(seed);
    expect(loaded.project).not.toHaveProperty('templates');
    expect(loaded.project.articles[0]).not.toHaveProperty('status');
    expect(getTemplates(loaded.project)).toEqual(starterTemplates);
  });

  it('persists arbitrary article kinds, draft status, and custom templates', () => {
    const template = {
      ...blankTemplate(), name: 'Spell', kind: 'Spell', body: ['A reusable working.'],
      facts: [{ label: 'Cost', value: 'One memory' }],
    };
    const project = { ...structuredClone(seed), templates: [template] };
    project.articles.push(createArticle(project, 'Saltbinding', template));
    project.articles.push({ ...createArticle(project, 'An uneasy alliance'), kind: 'Relationship', status: 'canon' });
    expect(saveProject(project)).toBe(true);
    expect(loadProject(seed)).toEqual({ project });
    expect(parseProjectJson(JSON.stringify(project, null, 2))).toEqual(project);
  });

  it('persists an explicitly empty template list without restoring defaults', () => {
    const project = { ...seed, templates: [] };
    expect(saveProject(project)).toBe(true);
    expect(getTemplates(loadProject(seed).project)).toEqual([]);
  });

  it('preserves corrupt saved data and falls back without throwing', () => {
    storage.setItem(STORAGE_KEY, '{"version":');
    storage.setItem.mockClear();
    const loaded = loadProject(seed);
    expect(loaded.project).toEqual(seed);
    expect(loaded.warning).toMatch(/could not be read/);
    expect(storage.getItem(STORAGE_KEY)).toBe('{"version":');
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it.each([
    ['version', (project: Record<string, unknown>) => { project.version = 2; }],
    ['empty manuscript', (project: Record<string, unknown>) => { project.scenes = []; }],
    ['scene HTML', (project: Record<string, unknown>) => { (project.scenes as SceneShape[])[0].html = null; }],
    ['duplicate scene IDs', (project: Record<string, unknown>) => { (project.scenes as unknown[]).push((project.scenes as unknown[])[0]); }],
    ['aliases', (project: Record<string, unknown>) => { (project.articles as ArticleShape[])[0].aliases = [23]; }],
    ['article facts', (project: Record<string, unknown>) => { (project.articles as ArticleShape[])[0].facts = [{ label: 'Eyes' }]; }],
    ['empty article name', (project: Record<string, unknown>) => { (project.articles as ArticleShape[])[0].name = ' '; }],
    ['empty article kind', (project: Record<string, unknown>) => { (project.articles as ArticleShape[])[0].kind = ' '; }],
    ['article status', (project: Record<string, unknown>) => { (project.articles as ArticleShape[])[0].status = 'maybe'; }],
    ['duplicate article IDs', (project: Record<string, unknown>) => { (project.articles as unknown[]).push((project.articles as unknown[])[0]); }],
  ])('rejects unsupported %s and keeps the stored bytes', (_, mutate) => {
    const damaged = structuredClone(seed) as unknown as Record<string, unknown>;
    mutate(damaged);
    const raw = JSON.stringify(damaged);
    storage.setItem(STORAGE_KEY, raw);
    const loaded = loadProject(seed);
    expect(loaded.project).toEqual(seed);
    expect(loaded.warning).toMatch(/unsupported or damaged/);
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it('returns false when the storage quota is exceeded', () => {
    storage.setItem.mockImplementation(() => { throw new Error('QuotaExceededError'); });
    expect(saveProject(seed)).toBe(false);
  });

  it('handles unavailable browser storage without throwing', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(loadProject(seed).warning).toBeTruthy();
    expect(saveProject(seed)).toBe(false);
    expect(clearProject()).toBe(false);
  });

  it('clears only this app’s saved project', () => {
    storage.setItem('unrelated-project', 'untouched');
    saveProject(seed);
    expect(clearProject()).toBe(true);
    expect(storage.getItem(STORAGE_KEY)).toBeNull();
    expect(storage.getItem('unrelated-project')).toBe('untouched');
  });
});

type SceneShape = { html: unknown };
type ArticleShape = { name?: unknown; aliases?: unknown; facts?: unknown; kind?: unknown; status?: unknown };

describe('project backup import', () => {
  it('round-trips a formatted JSON backup while preserving article links and facts', () => {
    const project = structuredClone(seed);
    project.scenes[0].html = '<p><a data-article-id="mara">Mara</a> entered the archive.</p>';
    const backup = `${JSON.stringify(project, null, 2)}\n`;
    expect(parseProjectJson(backup)).toEqual(project);
  });

  it.each([
    '{broken',
    'null',
    '[]',
    JSON.stringify({ ...seed, version: 2 }),
    JSON.stringify({ ...seed, scenes: [] }),
    JSON.stringify({ ...seed, articles: [{ ...seed.articles[0], facts: [{ value: 'missing label' }] }] }),
  ])('returns null for invalid or unsupported backup %s', (raw) => {
    expect(parseProjectJson(raw)).toBeNull();
  });

  it.each([
    ['non-array templates', {}],
    ['null templates', null],
    ['empty template name', [{ ...starterTemplates[0], name: ' ' }]],
    ['empty template type', [{ ...starterTemplates[0], kind: '' }]],
    ['empty template ID', [{ ...starterTemplates[0], id: '' }]],
    ['duplicate template IDs', [starterTemplates[0], starterTemplates[0]]],
    ['invalid template facts', [{ ...starterTemplates[0], facts: [{ label: 'Cost' }] }]],
    ['invalid template body', [{ ...starterTemplates[0], body: [123] }]],
    ['missing template description', [{ ...starterTemplates[0], description: undefined }]],
  ])('rejects %s instead of silently discarding template data', (_, templates) => {
    const project = { ...structuredClone(seed), templates };
    expect(parseProjectJson(JSON.stringify(project))).toBeNull();
    expect(saveProject(project as Project)).toBe(false);
  });
});

describe('manuscript export', () => {
  it('exports readable prose with headings, paragraph breaks, and decoded entities', () => {
    const output = manuscriptAsText(seed);
    expect(output).toContain('The Archive\nA novel');
    expect(output).toContain('Chapter 1 — A beginning\n\nMara & I.\n\n“Wait.”\nShe stopped.');
    expect(output).not.toMatch(/<\/?p>/);
    expect(output).not.toContain('Keeper of stories');
  });

  it('decodes quoted markup as prose, skips scripts, and preserves numeric Unicode', () => {
    const project = structuredClone(seed);
    project.scenes[0].html = '<p>&lt;door&gt; &#x1F511; &#8212; &quot;open&quot;</p><script>bad()</script>';
    expect(manuscriptAsText(project)).toContain('<door> 🔑 — "open"');
    expect(manuscriptAsText(project)).not.toContain('bad()');
  });
});
