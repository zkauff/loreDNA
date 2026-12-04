import { starterTemplates } from './articles';
import { parseProjectJson } from './storage';
import type { Project } from '../types';
import { seedProject } from '../data';

export interface Book { id: string; project: Project; revision?: string }
// Keep the original storage namespace so the rebrand preserves book selection and recovery drafts.
const ACTIVE_KEY = 'storykeeper-active-book-v1';
const DRAFT_PREFIX = 'storykeeper-book-draft-v1:';
const writes = new Map<string, Promise<void>>();
const revisions = new Map<string, string>();

export function newBook(title: string, subtitle: string): Project {
  return {
    version: 1, title: title.trim(), subtitle: subtitle.trim(),
    scenes: [{ id: crypto.randomUUID(), chapter: 1, title: 'Chapter One', subtitle: '', pov: '', location: '', storyTime: '', html: '<p></p>' }],
    articles: [], templates: structuredClone(starterTemplates),
  };
}

export function bookId(title: string) {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'book';
  return `${slug}-${crypto.randomUUID()}`;
}

export function rememberBook(id: string) {
  try { localStorage.setItem(ACTIVE_KEY, id); } catch { /* File saves do not depend on browser preferences. */ }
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

async function writeBook(id: string, project: Project, create: boolean) {
  const baseRevision = revisions.get(id);
  if (!create && !baseRevision) throw new Error('This draft has no saved revision. Export it as a backup, then load the latest saved book.');
  const response = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
    method: create ? 'POST' : 'PUT', headers: { 'Content-Type': 'application/json', ...(!create ? { 'If-Match': baseRevision! } : {}) }, body: JSON.stringify(project), signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'The book could not be saved. Please try again.');
  }
  const result = await response.json();
  if (typeof result.revision !== 'string') throw new Error('Reload loreDNA to finish updating its file service.');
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

export async function loadBooks(): Promise<{ books: Book[]; activeId: string; warning?: string }> {
  const response = await fetch('/api/projects', { cache: 'no-store', signal: AbortSignal.timeout(15_000) }).catch(() => {
    throw new Error('Your book library could not be opened. Start the local loreDNA server and try again.');
  });
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) {
    throw new Error('Your book library could not be opened. Start the local loreDNA server and try again.');
  }
  const body = await response.json() as { projects: Book[]; warning?: string };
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
  try { activeId = localStorage.getItem(ACTIVE_KEY) ?? ''; legacy = localStorage.getItem('storykeeper-project-v1'); } catch { /* Files still work. */ }
  if (legacy) {
    const project = parseProjectJson(legacy);
    if (project) {
      // Stable identity makes migration safe across reloads and multiple tabs. The old backup stays intact.
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(legacy));
      const id = `browser-import-${Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')}`;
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
  if (!books.length && !body.warning) {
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
