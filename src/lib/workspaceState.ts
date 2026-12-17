import type { Project } from '../types';

/** Where the author left off in a book. Browser-only; never part of the book file. */
export interface WorkspaceState {
  view: 'manuscript' | 'bible';
  sceneId: string;
  articleId: string;
  bookMode: 'continuous' | 'chapter';
}

const key = (bookId: string) => `loredna-workspace:${bookId}`;

/** Falls back to the book's first chapter/article for missing, stale, or malformed values. */
export function readWorkspaceState(bookId: string, project: Project): WorkspaceState {
  const fallback: WorkspaceState = { view: 'manuscript', sceneId: project.scenes[0].id, articleId: project.articles[0]?.id ?? '', bookMode: 'continuous' };
  try {
    const parsed = JSON.parse(localStorage.getItem(key(bookId)) || 'null');
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      view: parsed.view === 'bible' ? 'bible' : 'manuscript',
      sceneId: project.scenes.some(s => s.id === parsed.sceneId) ? parsed.sceneId : fallback.sceneId,
      articleId: project.articles.some(a => a.id === parsed.articleId) ? parsed.articleId : fallback.articleId,
      bookMode: parsed.bookMode === 'chapter' ? 'chapter' : 'continuous',
    };
  } catch { return fallback; }
}

/** Removes what this browser remembers about a deleted book's layout, so a new book with its ID starts fresh. */
export function forgetWorkspace(bookId: string): void {
  localStorage.removeItem(key(bookId));
  localStorage.removeItem(`loredna-bible-nav:${bookId}`);
}

export function writeWorkspaceState(bookId: string, state: WorkspaceState): void {
  try { localStorage.setItem(key(bookId), JSON.stringify(state)); } catch { /* A preference only. */ }
}
