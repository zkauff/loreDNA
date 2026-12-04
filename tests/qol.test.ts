// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { seedProject } from '../src/data';
import { articleDeletionImpact, deleteArticle, unlinkArticleInHtml } from '../src/lib/articleDeletion';
import { reorderChapter } from '../src/lib/chapters';
import { manuscriptLines, searchProject } from '../src/lib/search';
import { readWorkspaceState, writeWorkspaceState } from '../src/lib/workspaceState';
import type { Project } from '../src/types';

const project = (): Project => structuredClone(seedProject);

describe('article deletion', () => {
  it('unwraps only links to the deleted article and keeps the words', () => {
    const html = '<p>By <a data-article-id="mara" data-link-source="auto" href="#">Mara <em>Venn</em></a> and <a data-article-id="iven">Iven</a>.</p>';
    expect(unlinkArticleInHtml(html, 'mara')).toBe('<p>By Mara <em>Venn</em> and <a data-article-id="iven">Iven</a>.</p>');
    expect(unlinkArticleInHtml('<p>Plain</p>', 'mara')).toBe('<p>Plain</p>');
  });

  it('reparents subpages, drops connections and leaves the rest of the book alone', () => {
    const base = project();
    const [parent, child, other] = base.articles;
    base.articles = base.articles.map(a => a.id === child.id ? { ...a, parentId: parent.id } : a.id === other.id ? { ...a, relatedIds: [...a.relatedIds, parent.id] } : a);
    base.articles = base.articles.map(a => a.id === parent.id ? { ...a, parentId: null } : a);
    const impact = articleDeletionImpact(base, parent.id);
    expect(impact.subpages).toBe(1);
    expect(impact.connections).toBeGreaterThanOrEqual(1);
    const next = deleteArticle(base, parent.id);
    expect(next.articles.some(a => a.id === parent.id)).toBe(false);
    expect(next.articles.find(a => a.id === child.id)?.parentId).toBeNull();
    expect(next.articles.every(a => !a.relatedIds.includes(parent.id))).toBe(true);
    expect(next.scenes.every(s => !s.html.includes(`data-article-id="${parent.id}"`))).toBe(true);
    expect(next.templates).toBe(base.templates);
  });

  it('rejects an unknown article', () => {
    expect(() => deleteArticle(project(), 'missing')).toThrow();
  });
});

describe('chapter drag reorder', () => {
  const ids = (list: Project['scenes']) => list.map(s => s.id);
  it('moves a chapter forwards and backwards and renumbers', () => {
    const scenes = project().scenes;
    const [a, b, c] = ids(scenes);
    expect(ids(reorderChapter(scenes, a, 3))).toEqual([b, c, a]);
    expect(ids(reorderChapter(scenes, c, 0))).toEqual([c, a, b]);
    expect(reorderChapter(scenes, c, 0).map(s => s.chapter)).toEqual([1, 2, 3]);
  });
  it('returns the same list for no-op drops', () => {
    const scenes = project().scenes;
    expect(reorderChapter(scenes, scenes[1].id, 1)).toBe(scenes);
    expect(reorderChapter(scenes, scenes[1].id, 2)).toBe(scenes);
    expect(reorderChapter(scenes, 'missing', 0)).toBe(scenes);
  });
});

describe('story search', () => {
  it('splits paragraphs and lines', () => {
    expect(manuscriptLines('<p>One</p><p>Two<br>Three</p><p></p>')).toEqual(['One', 'Two', 'Three']);
  });
  it('counts matches and returns a passage from one paragraph', () => {
    const base = project();
    base.scenes = [{ ...base.scenes[0], html: '<p>The river rose. The <strong>river</strong> fell.</p><p>No match here.</p><p>A river again.</p>' }];
    const [scene] = searchProject(base, 'RIVER').filter(r => r.type === 'scene');
    expect(scene.type === 'scene' && scene.matches).toBe(3);
    if (scene.type !== 'scene') throw new Error();
    expect(scene.snippet?.match).toBe('river');
    expect('The river rose. The river fell.').toContain(scene.quote);
  });
  it('lists every chapter for an empty query', () => {
    const base = project();
    expect(searchProject(base, '  ').filter(r => r.type === 'scene')).toHaveLength(base.scenes.length);
  });
});

describe('workspace memory', () => {
  beforeEach(() => localStorage.clear());
  it('round-trips and ignores stale ids', () => {
    const base = project();
    writeWorkspaceState('book', { view: 'bible', sceneId: base.scenes[2].id, articleId: 'gone', bookMode: 'chapter' });
    expect(readWorkspaceState('book', base)).toEqual({ view: 'bible', sceneId: base.scenes[2].id, articleId: base.articles[0].id, bookMode: 'chapter' });
  });
  it('falls back for malformed data', () => {
    localStorage.setItem('loredna-workspace:book', '{nope');
    expect(readWorkspaceState('book', project()).view).toBe('manuscript');
  });
});
