import { starterTemplates } from './articles';
import { newChapterId } from './chapters';
import { freeId, slug } from './ids';
import { parseProjectJson } from './storage';
import { forgetWorkspace } from './workspaceState';
import type { Project } from '../types';
import { seedProject } from '../data';

export interface Book { id: string; project: Project; revision?: string }
// Keep the original storage namespace so the rebrand preserves book selection and recovery drafts.
const ACTIVE_KEY = 'storykeeper-active-book-v1';
const DRAFT_PREFIX = 'storykeeper-book-draft-v1:';
const LEGACY_KEY = 'storykeeper-project-v1';
const LEGACY_ID = 'browser-import-';
const writes = new Map<string, Promise<void>>();
const revisions = new Map<string, string>();

export function newBook(title: string, subtitle: string): Project {
  return {
    version: 1, title: title.trim(), subtitle: subtitle.trim(),
    scenes: [{ id: newChapterId([]), chapter: 1, title: 'Chapter One', subtitle: '', pov: '', location: '', storyTime: '', html: '<p></p>' }],
    articles: [], templates: structuredClone(starterTemplates),
  };
}

/** A short ID people can type: the title, then title-1, title-2… when it is already taken. */
export function bookId(title: string, taken: (id: string) => boolean) {
  return freeId(slug(title, 'book'), taken);
}

export function rememberBook(id: string) {
  try { localStorage.setItem(ACTIVE_KEY, id); } catch { /* Saves do not depend on browser preferences. */ }
}

export function cacheDraft(id: string, project: Project): boolean {
  try { localStorage.setItem(`${DRAFT_PREFIX}${id}`, JSON.stringify({ project, baseRevision: revisions.get(id) })); return true; }
  catch { return false; }
}

export function readDraft(id: string): Project | null {
  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${id}`) ?? '';
    const value = JSON.parse(raw);
    return parseProjectJson(value.project ? JSON.stringify(value.project) : raw);
  }
  catch { return null; }
}

/** Discard is explicit in the UI; never silently rebase an unsaved recovery draft. */
export async function reloadSavedBook(id: string): Promise<Project> {
  if (writes.has(id)) throw new Error('Wait for the current save to finish before reloading.');
  const response = await fetch(`/api/projects/${encodeURIComponent(id)}`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error('The latest saved book could not be opened.');
  const { project, revision } = await response.json();
  if (!parseProjectJson(JSON.stringify(project)) || typeof revision !== 'string') throw new Error('Invalid book response.');
  localStorage.removeItem(`${DRAFT_PREFIX}${id}`);
  revisions.set(id, revision);
  return project;
}

class BookExists extends Error {}

async function writeBook(id: string, project: Project, create: boolean) {
  const baseRevision = revisions.get(id);
  if (!create && !baseRevision) throw new Error('This draft has no saved revision. Export it as a backup, then load the latest saved book.');
  const response = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: create ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json', ...(!create ? { 'If-Match': baseRevision! } : {}) }, body: JSON.stringify(project), signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = body?.error || 'The book could not be saved. Please try again.';
    throw create && response.status === 409 ? new BookExists(message) : new Error(message);
  }
  const result = await response.json();
  if (typeof result.revision !== 'string') throw new Error('Reload loreDNA to finish updating its book service.');
  revisions.set(id, result.revision);
  // An edit queued during this save is based on our now-saved state, not an
  // unrelated external revision. Advance its recovery baseline with this save.
  const draft = readDraft(id);
  if (draft) cacheDraft(id, draft);
}

export function persistBook(id: string, project: Project, create = false): Promise<void> {
  // Serialize requests so an older autosave cannot land after a newer one.
  const pending = (writes.get(id) ?? Promise.resolve()).catch(() => {}).then(() => writeBook(id, project, create));
  writes.set(id, pending);
  return pending.then(() => {
    // An earlier save must not clear recovery data while a later write is queued,
    // even when the author has undone their edits back to the earlier content.
    if (writes.get(id) !== pending) return;
    try {
      if (JSON.stringify(readDraft(id)) === JSON.stringify(project)) localStorage.removeItem(`${DRAFT_PREFIX}${id}`);
    } catch { /* Preserve the recovery copy if browser storage is unavailable. */ }
  }).finally(() => { if (writes.get(id) === pending) writes.delete(id); });
}

/** Saves a new book under the first free ID for its title and returns that ID. */
export async function createBook(project: Project, existingIds: string[]): Promise<string> {
  const used = new Set(existingIds);
  for (;;) {
    // A leftover recovery draft belongs to an earlier book with this ID; reusing the ID
    // would open that draft in place of the new book.
    const id = bookId(project.title, candidate => used.has(candidate) || readDraft(candidate) !== null);
    try { await persistBook(id, project, true); return id; }
    catch (error) {
      // Another tab can create a book this one has not loaded. Move on to the next number.
      if (!(error instanceof BookExists)) throw error;
      used.add(id);
    }
  }
}

async function legacyBookId(legacy: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(legacy));
  return `${LEGACY_ID}${Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}

/** Permanently deletes a book, then everything this browser kept for it. */
export function deleteBook(id: string): Promise<void> {
  // Queued behind saves in progress, so none of them can land after the deletion.
  const pending = (writes.get(id) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const revision = revisions.get(id);
    if (!revision) throw new Error('This draft has no saved revision. Load the latest saved book, then delete it.');
    const response = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE', headers: { 'If-Match': revision }, signal: AbortSignal.timeout(15_000),
    }).catch(() => { throw new Error('The book could not be deleted. Check that the local loreDNA server is running, then try again.'); });
    // Not found means another tab, or an earlier attempt whose reply was lost, already deleted it.
    if (!response.ok && response.status !== 404) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error || 'The book could not be deleted. Please try again.');
    }
    revisions.delete(id);
    try {
      localStorage.removeItem(`${DRAFT_PREFIX}${id}`);
      forgetWorkspace(id);
      if (localStorage.getItem(ACTIVE_KEY) === id) localStorage.removeItem(ACTIVE_KEY);
      // The copy this book was migrated from would otherwise bring it back on the next visit.
      const legacy = id.startsWith(LEGACY_ID) ? localStorage.getItem(LEGACY_KEY) : null;
      if (legacy && await legacyBookId(legacy) === id) localStorage.removeItem(LEGACY_KEY);
    } catch { /* The book itself is deleted. */ }
  });
  writes.set(id, pending);
  return pending.finally(() => { if (writes.get(id) === pending) writes.delete(id); });
}

export async function loadBooks(): Promise<{ books: Book[]; activeId: string; warning?: string }> {
  const response = await fetch('/api/projects', { cache: 'no-store', signal: AbortSignal.timeout(15_000) }).catch(() => {
    throw new Error('Your book library could not be opened. Start the local loreDNA server and try again.');
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'Your book library could not be opened. Start the local loreDNA server and try again.');
  }
  if (!response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('Your book library could not be opened. Start the local loreDNA server and try again.');
  }
  const body = await response.json() as { projects: Book[]; warning?: string; emptied?: boolean };
  if (!Array.isArray(body.projects)) throw new Error('The book library returned an unsupported format.');
  const books = body.projects;
  for (const book of books) {
    let revision = book.revision;
    if (readDraft(book.id)) {
      try { revision = JSON.parse(localStorage.getItem(`${DRAFT_PREFIX}${book.id}`)!).baseRevision; }
      catch { revision = undefined; }
    }
    if (revision) revisions.set(book.id, revision); else revisions.delete(book.id);
  }
  const warnings = body.warning ? [body.warning] : [];
  let activeId = '';
  let legacy: string | null = null;
  try { activeId = localStorage.getItem(ACTIVE_KEY) ?? ''; legacy = localStorage.getItem(LEGACY_KEY); } catch { /* The library still works. */ }
  if (legacy) {
    const project = parseProjectJson(legacy);
    if (project) {
      // Stable identity makes migration safe across reloads and multiple tabs. The old backup stays intact.
      const id = await legacyBookId(legacy);
      if (!books.some(book => book.id === id)) {
        try { await persistBook(id, project, true); books.push({ id, project }); }
        catch {
          // Another tab (or a development remount) may have completed the same import.
          const retry = await fetch('/api/projects', { cache: 'no-store' });
          const existing = retry.ok ? ((await retry.json()).projects as Book[]).find(book => book.id === id) : undefined;
          if (existing) books.push(existing);
          else throw new Error('Your existing browser project could not be moved to the book library. It is still preserved in this browser. Please try again.');
        }
      }
      if (!activeId) activeId = id;
    } else warnings.push('Your previous browser project could not be read. Its saved data has been left untouched.');
  }
  // An author who deleted every book gets an empty library, not the sample again.
  if (!books.length && !body.warning && !body.emptied) {
    try { await persistBook('the-salt-archive', seedProject, true); books.push({ id: 'the-salt-archive', project: structuredClone(seedProject) }); }
    catch {
      const retry = await fetch('/api/projects', { cache: 'no-store' });
      if (!retry.ok) throw new Error('The sample book could not be created. Please try again.');
      books.push(...((await retry.json()).projects as Book[]));
      if (!books.length) throw new Error('The sample book could not be created. Please try again.');
    }
  }
  if (!books.some(book => book.id === activeId)) activeId = books[0]?.id ?? '';
  return { books, activeId, warning: warnings.join(' ') || undefined };
}
