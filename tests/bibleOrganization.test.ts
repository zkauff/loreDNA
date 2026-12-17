import { describe, expect, it } from 'vitest';
import { articleMatches, articlePath, descendants, moveArticle, normalizeTags, validArticleHierarchy, visibleArticleIds } from '../src/lib/bibleOrganization';
import { parseProjectJson } from '../src/lib/storage';
import { createArticle } from '../src/lib/articles';
import { seedProject } from '../src/data';
import type { Article } from '../src/types';

function pages(): Article[] {
  return [
    { ...createArticle(seedProject, 'Oberon'), id: 'moon', kind: 'Location', status: 'canon', pinned: true },
    { ...createArticle(seedProject, 'Resistance'), id: 'resistance', parentId: 'moon', kind: 'Faction', tags: ['Oberon'], relatedIds: ['shaw'] },
    { ...createArticle(seedProject, 'Ansel Shaw'), id: 'shaw', parentId: 'resistance', kind: 'Character', tags: ['survivors'], body: ['His autonomy is dependable.'] },
    { ...createArticle(seedProject, 'Titan'), id: 'titan', kind: 'Location' },
  ];
}

describe('story bible organization', () => {
  it('moves a branch without changing its descendants, content, canon or relationships', () => {
    const articles = pages();
    const snapshot = structuredClone(articles);
    const moved = moveArticle(articles, 'resistance', 'titan');
    expect(articlePath(moved, 'shaw').map(a => a.name)).toEqual(['Titan', 'Resistance', 'Ansel Shaw']);
    expect(moved[1]).toEqual({ ...snapshot[1], parentId: 'titan' });
    expect(moved[2]).toEqual(snapshot[2]);
    expect(articles).toEqual(snapshot);
    expect(articlePath(moveArticle(moved, 'resistance', null), 'shaw').map(a => a.id)).toEqual(['resistance', 'shaw']);
  });

  it('rejects self, descendant and cross-book parents', () => {
    const articles = pages();
    expect(descendants(articles, 'moon')).toEqual(new Set(['resistance', 'shaw']));
    expect(() => moveArticle(articles, 'moon', 'shaw')).toThrow(/subpages/);
    expect(() => moveArticle(articles, 'moon', 'moon')).toThrow(/itself/);
    expect(() => moveArticle(articles, 'shaw', 'other-book')).toThrow(/this book/);
    expect(() => moveArticle(articles, 'missing', null)).toThrow(/no longer/);
  });

  it('retains ancestors of search results and respects draft/canon filters', () => {
    const articles = pages();
    expect([...visibleArticleIds(articles, '#survivors', 'draft')]).toEqual(['moon', 'resistance', 'shaw']);
    expect(articleMatches(articles[0], '#survivors', 'draft')).toBe(false);
    expect([...visibleArticleIds(articles, 'dependable')]).toEqual(['moon', 'resistance', 'shaw']);
    expect([...visibleArticleIds(articles, '#survivors', 'canon')]).toEqual([]);
    expect(articleMatches({ ...articles[0], status: undefined }, '', 'canon')).toBe(true);
    expect(articleMatches(articles[2], 'not in the story')).toBe(false);
  });

  it('round-trips optional organization in backups while retaining legacy books', () => {
    const project = { ...structuredClone(seedProject), articles: pages() };
    expect(parseProjectJson(JSON.stringify(project))).toEqual(project);
    expect(parseProjectJson(JSON.stringify(seedProject))).toEqual(seedProject);
    expect(normalizeTags([' Oberon ', '#oberon', '', 'Resistance', '  ##survivors'])).toEqual(['Oberon', 'Resistance', 'survivors']);
  });

  it.each([
    ['missing parent', { parentId: 'missing' }],
    ['self parent', { parentId: 'moon' }],
    ['descendant parent', { parentId: 'shaw' }],
    ['invalid parent', { parentId: 23 }],
    ['empty parent', { parentId: '' }],
    ['invalid tags', { tags: [12] }],
    ['empty tag', { tags: [' '] }],
    ['invalid pin', { pinned: 'yes' }],
  ])('rejects %s instead of silently losing organization', (_, patch) => {
    const articles = pages();
    const malformed = { ...seedProject, articles: articles.map(a => a.id === 'moon' ? { ...a, ...patch } : a) };
    expect(parseProjectJson(JSON.stringify(malformed))).toBeNull();
  });

  it('detects multi-page cycles and handles hostile IDs without object-key collisions', () => {
    const articles = pages();
    articles[0].parentId = 'shaw';
    expect(validArticleHierarchy(articles)).toBe(false);
    expect(articlePath(articles, 'shaw')).toHaveLength(3);
    const unusual = [{ ...articles[0], id: '__proto__', parentId: null }, { ...articles[1], id: 'constructor', parentId: '__proto__' }];
    expect(validArticleHierarchy(unusual)).toBe(true);
    expect(articlePath(unusual, 'constructor').map(a => a.id)).toEqual(['__proto__', 'constructor']);
  });
});
