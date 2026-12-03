import type { Article } from '../types';

export interface ArticleMatch {
  /** UTF-16 offsets into the original, unmodified text. */
  from: number;
  to: number;
  articleId: string;
}

type LinkableArticle = Pick<Article, 'id' | 'name' | 'aliases'>;
const wordCharacter = /[\p{L}\p{N}\p{M}_]/u;
const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Normalize accents without losing positions in the original document. */
function normalizedText(text: string): { text: string; offsets: (number | undefined)[] } {
  const parts: string[] = [];
  const offsets: (number | undefined)[] = [];
  let length = 0;
  for (const { segment, index } of segmenter.segment(text)) {
    const normalized = segment.normalize('NFC');
    parts.push(normalized);
    offsets[length] = index;
    if (normalized === segment) {
      for (let offset = 1; offset < normalized.length; offset += 1) {
        offsets[length + offset] = index + offset;
      }
    }
    length += normalized.length;
    offsets[length] = index + segment.length;
  }
  offsets[length] = text.length;
  return { text: parts.join(''), offsets };
}

function characterBefore(text: string, offset: number): string {
  if (offset === 0) return '';
  const code = text.charCodeAt(offset - 1);
  return text.slice(offset - (code >= 0xdc00 && code <= 0xdfff ? 2 : 1), offset);
}

function characterAfter(text: string, offset: number): string {
  const code = text.codePointAt(offset);
  return code === undefined ? '' : String.fromCodePoint(code);
}

function escapePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Find literal article names and aliases in plain text. Longer matches win at
 * each position. An ambiguous match consumes its span but creates no link, so
 * a shorter alias inside the same name cannot accidentally choose an article.
 * Unicode case folding is locale-independent; accents remain significant.
 */
export function findArticleMatches(text: string, articles: LinkableArticle[]): ArticleMatch[] {
  if (!text || articles.length === 0) return [];

  const terms = new Map<string, Set<string>>();
  for (const article of articles) {
    for (const value of [article.name, ...article.aliases]) {
      // Keep original casing: lowercasing can expand a character (for example
      // İ), making even its exact spelling stop matching under /iu.
      const term = value.normalize('NFC').trim().replace(/\s+/g, ' ');
      if (!term) continue;
      const owners = terms.get(term) ?? new Set<string>();
      owners.add(article.id);
      terms.set(term, owners);
    }
  }

  const normalized = normalizedText(text);
  const candidates: { from: number; to: number; owners: Set<string> }[] = [];
  for (const [term, owners] of terms) {
    const expression = new RegExp(term.split(' ').map(escapePattern).join('\\s+'), 'giu');
    let match: RegExpExecArray | null;
    while ((match = expression.exec(normalized.text)) !== null) {
      const from = match.index;
      const to = from + match[0].length;
      // Consider overlapping occurrences too; another, longer term may occupy
      // the first occurrence. Advance by a code point to avoid surrogate loops.
      expression.lastIndex = from + characterAfter(normalized.text, from).length;
      if (wordCharacter.test(characterBefore(normalized.text, from))
        || wordCharacter.test(characterAfter(normalized.text, to))) continue;
      const originalFrom = normalized.offsets[from];
      const originalTo = normalized.offsets[to];
      if (originalFrom === undefined || originalTo === undefined) continue;
      candidates.push({ from: originalFrom, to: originalTo, owners });
    }
  }

  candidates.sort((a, b) => a.from - b.from || b.to - a.to);
  const matches: ArticleMatch[] = [];
  let consumedUntil = 0;
  for (let index = 0; index < candidates.length;) {
    const candidate = candidates[index];
    const owners = new Set(candidate.owners);
    index += 1;
    // Different spellings can be equivalent under Unicode case folding even
    // when their strings differ (for example s and long s).
    while (index < candidates.length && candidates[index].from === candidate.from
      && candidates[index].to === candidate.to) {
      candidates[index].owners.forEach((owner) => owners.add(owner));
      index += 1;
    }
    if (candidate.from < consumedUntil) continue;
    consumedUntil = candidate.to;
    if (owners.size === 1) {
      matches.push({ from: candidate.from, to: candidate.to, articleId: [...owners][0] });
    }
  }
  return matches;
}
