import { describe, expect, it } from 'vitest';
import { findArticleMatches } from '../src/lib/articleMatching';

const mara = { id: 'mara', name: 'Mara Venn', aliases: ['Mara', 'The Archivist'] };
const greyhaven = { id: 'greyhaven', name: 'Greyhaven', aliases: ['The Grey City'] };

function namedMatches(text: string, articles = [mara, greyhaven]) {
  return findArticleMatches(text, articles).map((match) => ({
    text: text.slice(match.from, match.to), articleId: match.articleId,
  }));
}

describe('article title and alias matching', () => {
  it('matches titles, aliases, case variants, and repeated mentions', () => {
    expect(namedMatches('Mara Venn left GREYHAVEN. The archivist called Mara.')).toEqual([
      { text: 'Mara Venn', articleId: 'mara' },
      { text: 'GREYHAVEN', articleId: 'greyhaven' },
      { text: 'The archivist', articleId: 'mara' },
      { text: 'Mara', articleId: 'mara' },
    ]);
  });

  it('prefers the longest title or alias at each position regardless of article order', () => {
    const articles = [{ id: 'short', name: 'Mara', aliases: [] }, mara];
    const expected = [{ text: 'Mara Venn', articleId: 'mara' }];
    expect(namedMatches('Mara Venn', articles)).toEqual(expected);
    expect(namedMatches('Mara Venn', [...articles].reverse())).toEqual(expected);
  });

  it('does not link letters, numbers, marks, or underscores within larger words', () => {
    const iven = { id: 'iven', name: 'Iven', aliases: [] };
    expect(namedMatches('given Iven2 Iven_ _Iven éIven Ivené Iven\u0301 Iven', [iven]))
      .toEqual([{ text: 'Iven', articleId: 'iven' }]);
  });

  it('allows possessives, punctuation, and hyphens surrounding a name', () => {
    expect(namedMatches('Mara’s note; Mara\'s map. (Mara)—Greyhaven-bound.')).toEqual([
      { text: 'Mara', articleId: 'mara' },
      { text: 'Mara', articleId: 'mara' },
      { text: 'Mara', articleId: 'mara' },
      { text: 'Greyhaven', articleId: 'greyhaven' },
    ]);
  });

  it('supports flexible whitespace without changing the original offsets', () => {
    const text = '  Mara\u00a0 \nVenn visited The\tGrey   City.';
    expect(namedMatches(text)).toEqual([
      { text: 'Mara\u00a0 \nVenn', articleId: 'mara' },
      { text: 'The\tGrey   City', articleId: 'greyhaven' },
    ]);
    expect(findArticleMatches(text, [mara])[0].from).toBe(2);
  });

  it('trims and normalizes aliases and ignores blank names', () => {
    expect(namedMatches('The archivist', [{ id: 'm', name: ' ', aliases: ['\n', '  The \tArchivist  '] }]))
      .toEqual([{ text: 'The archivist', articleId: 'm' }]);
  });

  it('treats regular expression punctuation literally', () => {
    const names = ['C++', 'A.B', '[North]', 'Why?', '(Echo)', 'A|B', '$Coin', 'Path\\Gate', 'x*y', '{Key}'];
    const articles = names.map((name, index) => ({ id: `${index}`, name, aliases: [] }));
    expect(namedMatches(names.join(' / '), articles)).toEqual(names.map((text, index) => ({ text, articleId: `${index}` })));
    expect(namedMatches('A-B AAB Why PathGate xy', articles)).toEqual([]);
  });

  it('returns UTF-16 offsets after supplementary Unicode characters', () => {
    const text = '🌙 Mara met 𐐀ren.';
    const articles = [mara, { id: 'deseret', name: '𐐨ren', aliases: [] }];
    expect(findArticleMatches(text, articles)).toEqual([
      { from: 3, to: 7, articleId: 'mara' },
      { from: 12, to: 17, articleId: 'deseret' },
    ]);
  });

  it('recognizes Unicode letters as boundaries, including supplementary letters', () => {
    expect(namedMatches('𐐀Mara Mara𐐀 Mara')).toEqual([{ text: 'Mara', articleId: 'mara' }]);
  });

  it('matches composed and decomposed accents with original offsets', () => {
    const article = { id: 'elodie', name: 'Élodie', aliases: [] };
    const text = '🌙 E\u0301lodie met élodie.';
    expect(findArticleMatches(text, [article])).toEqual([
      { from: 3, to: 10, articleId: 'elodie' },
      { from: 15, to: 21, articleId: 'elodie' },
    ]);
    expect(namedMatches('Élodie Elodie', [{ ...article, name: 'E\u0301lodie' }]))
      .toEqual([{ text: 'Élodie', articleId: 'elodie' }]);
  });

  it('normalizes Hangul composition while preserving source positions', () => {
    const text = '한 came.';
    expect(findArticleMatches(text, [{ id: 'han', name: '한', aliases: [] }]))
      .toEqual([{ from: 0, to: 3, articleId: 'han' }]);
  });

  it('preserves exact spelling when lowercasing would expand a Unicode character', () => {
    expect(namedMatches('İpek arrived.', [{ id: 'ipek', name: 'İpek', aliases: [] }]))
      .toEqual([{ text: 'İpek', articleId: 'ipek' }]);
  });

  it('does not treat repeated aliases belonging to the same article as ambiguous', () => {
    expect(namedMatches('Mara Venn', [{ ...mara, aliases: ['Mara Venn', ' mara   venn '] }]))
      .toEqual([{ text: 'Mara Venn', articleId: 'mara' }]);
  });

  it('skips aliases shared by different articles, including title-alias collisions', () => {
    expect(namedMatches('Mara The archivist Greyhaven', [mara, greyhaven,
      { id: 'other', name: 'the ARCHIVIST', aliases: ['MARA'] },
    ])).toEqual([{ text: 'Greyhaven', articleId: 'greyhaven' }]);
  });

  it('does not fall back to a shorter alias inside an ambiguous full name', () => {
    expect(namedMatches('Mara Venn and Mara', [mara,
      { id: 'other', name: 'MARA   VENN', aliases: [] },
    ])).toEqual([{ text: 'Mara', articleId: 'mara' }]);
  });

  it('blocks overlapping aliases starting inside an ambiguous span', () => {
    const articles = [
      { id: 'one', name: 'North Gate', aliases: [] },
      { id: 'two', name: 'north gate', aliases: [] },
      { id: 'three', name: 'Gate Road', aliases: [] },
    ];
    expect(namedMatches('North Gate Road', articles)).toEqual([]);
  });

  it('recognizes ambiguous spellings equivalent under Unicode case folding', () => {
    expect(namedMatches('Salt', [
      { id: 'one', name: 'Salt', aliases: [] },
      { id: 'two', name: 'ſalt', aliases: [] },
    ])).toEqual([]);
  });

  it('keeps later overlapping occurrences available after another match wins first', () => {
    const articles = [
      { id: 'first', name: 'The North', aliases: [] },
      { id: 'second', name: 'North North', aliases: [] },
    ];
    expect(namedMatches('The North North North', articles)).toEqual([
      { text: 'The North', articleId: 'first' },
      { text: 'North North', articleId: 'second' },
    ]);
  });

  it('returns no matches for empty inputs and leaves article data unchanged', () => {
    const articles = [structuredClone(mara)];
    const original = structuredClone(articles);
    expect(findArticleMatches('', articles)).toEqual([]);
    expect(findArticleMatches('Mara', [])).toEqual([]);
    findArticleMatches('Mara', articles);
    expect(articles).toEqual(original);
  });
});
