import type { Project } from '../types';
import { articleMatches } from './bibleOrganization';
import { plainText } from './continuity';

export interface SceneSearchResult {
  type: 'scene'; id: string; title: string; subtitle: string;
  /** Total matches in the chapter's text (0 when only the title matched). */
  matches: number;
  /** A short excerpt around the first match, split so the match can be emphasized. */
  snippet?: { before: string; match: string; after: string };
  /** Text from within a single paragraph, used to highlight and scroll to the passage. */
  quote?: string;
}
export interface ArticleSearchResult { type: 'article'; id: string; title: string; subtitle: string }
export type SearchResult = SceneSearchResult | ArticleSearchResult;

const SNIPPET_CONTEXT = 60;

/** One entry per paragraph or line, matching the text blocks the editor highlights. */
export function manuscriptLines(html: string): string[] {
  return html.split(/<\/(?:p|div|h[1-6]|li|blockquote)>|<br\s*\/?\s*>/i).map(plainText).filter(Boolean);
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  for (let index = haystack.indexOf(needle); index !== -1; index = haystack.indexOf(needle, index + needle.length)) count++;
  return count;
}

function excerpt(line: string, index: number, length: number) {
  let start = Math.max(0, index - SNIPPET_CONTEXT);
  let end = Math.min(line.length, index + length + SNIPPET_CONTEXT);
  // Prefer to cut at word boundaries so excerpts do not start or end mid-word.
  if (start > 0) { const space = line.indexOf(' ', start); if (space !== -1 && space < index) start = space + 1; }
  if (end < line.length) { const space = line.lastIndexOf(' ', end); if (space > index + length) end = space; }
  return {
    snippet: { before: `${start > 0 ? '…' : ''}${line.slice(start, index)}`, match: line.slice(index, index + length), after: `${line.slice(index + length, end)}${end < line.length ? '…' : ''}` },
    quote: line.slice(start, end),
  };
}

export function searchProject(project: Project, query: string): SearchResult[] {
  const q = query.trim().toLocaleLowerCase();
  const scenes: SceneSearchResult[] = [];
  for (const scene of project.scenes) {
    const subtitle = [`Chapter ${scene.chapter}`, scene.pov].filter(Boolean).join(' · ');
    if (!q) { scenes.push({ type: 'scene', id: scene.id, title: scene.title, subtitle, matches: 0 }); continue; }
    let matches = 0;
    let first: { snippet?: SceneSearchResult['snippet']; quote: string } | undefined;
    for (const line of manuscriptLines(scene.html)) {
      const lower = line.toLocaleLowerCase();
      const found = countOccurrences(lower, q);
      if (!found) continue;
      matches += found;
      // Case folding can change string length for a few scripts; then fall back to the line itself.
      if (!first) first = lower.length === line.length ? excerpt(line, lower.indexOf(q), q.length) : { quote: line };
    }
    if (matches || scene.title.toLocaleLowerCase().includes(q)) scenes.push({ type: 'scene', id: scene.id, title: scene.title, subtitle, matches, snippet: first?.snippet, quote: first?.quote });
  }
  const articles: ArticleSearchResult[] = project.articles.filter(a => articleMatches(a, q)).map(a => ({ type: 'article', id: a.id, title: a.name, subtitle: a.kind }));
  return [...scenes, ...articles];
}
