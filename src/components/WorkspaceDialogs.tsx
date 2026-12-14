import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { ArticleDeletionImpact } from '../lib/articleDeletion';
import type { Article, Project } from '../types';
import { Modal } from './Modal';

export const modKey = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

export function BookDetailsDialog({ project, onSave, onClose }: {
  project: Project; onSave: (details: { title: string; subtitle: string }) => void; onClose: () => void;
}) {
  const [title, setTitle] = useState(project.title);
  const [subtitle, setSubtitle] = useState(project.subtitle);
  return <Modal title="Book details" onClose={onClose}>
    <form className="bible-form modal-form" onSubmit={event => {
      event.preventDefault();
      if (!title.trim()) return;
      onSave({ title: title.trim(), subtitle: subtitle.trim() });
    }}>
      <p className="form-intro">Rename this book or change its subtitle. Its chapters, story bible and ID stay the same.</p>
      <label>Book title<input autoFocus required maxLength={160} value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label>Subtitle <span className="label-hint">Optional</span><input maxLength={240} placeholder="A novel by you" value={subtitle} onChange={event => setSubtitle(event.target.value)} /></label>
      <div className="form-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="review-button" disabled={!title.trim()}>Save details</button></div>
    </form>
  </Modal>;
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function DeleteArticleDialog({ article, impact, parentName, onBackup, onDelete, onClose }: {
  article: Article; impact: ArticleDeletionImpact; parentName?: string;
  onBackup: () => void; onDelete: () => void; onClose: () => void;
}) {
  const effects = [
    impact.subpages > 0 && `${plural(impact.subpages, 'subpage')} will move up to ${parentName ? `“${parentName}”` : 'the top level'}.`,
    impact.connections > 0 && `${plural(impact.connections, 'connection')} from other articles will be removed.`,
    impact.chapters > 0 && `Links to it in ${plural(impact.chapters, 'chapter')} become plain text. Your prose is not changed.`,
  ].filter((effect): effect is string => Boolean(effect));
  return <Modal title={`Delete “${article.name}”?`} onClose={onClose}>
    <p className="modal-description">This removes the article, its fields and its text from this book. It cannot be undone. Export a backup first if you might want it back.</p>
    {effects.length > 0 && <ul className="delete-effects">{effects.map(effect => <li key={effect}>{effect}</li>)}</ul>}
    <div className="modal-actions"><button className="secondary-button" onClick={onBackup}>Export backup</button><button className="danger-button" onClick={onDelete}><Trash2 size={15} />Delete article</button></div>
  </Modal>;
}

/** Titles may contain curly quotes or double spaces that are awkward to type back. */
const typed = (title: string) => title.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();

export function DeleteBookDialog({ project, words, onBackup, onDelete, onClose }: {
  project: Project; words: number; onBackup: () => void; onDelete: () => Promise<void>; onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirmed = typed(title) === typed(project.title);
  return <Modal title={`Delete “${project.title}”?`} onClose={() => { if (!busy) onClose(); }}>
    <form className="bible-form modal-form" onSubmit={async event => {
      event.preventDefault(); if (!confirmed || busy) return;
      setBusy(true); setError('');
      // On success the workspace closes, taking this dialog with it.
      try { await onDelete(); }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'The book could not be deleted.'); setBusy(false); }
    }}>
      <p className="form-intro">This permanently deletes the whole book: {plural(project.scenes.length, 'chapter')} ({words.toLocaleString()} {words === 1 ? 'word' : 'words'}), {plural(project.articles.length, 'article')}, its own templates, and any earlier versions kept from Storyforge edits. It cannot be undone. Export a backup first if you might want it back.</p>
      <p className="form-intro">Your other books and the templates you share between books are not affected.</p>
      <label>Type the book’s title to confirm<input autoFocus autoComplete="off" spellCheck={false} placeholder={project.title} value={title} onChange={event => setTitle(event.target.value)} disabled={busy} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="secondary-button" disabled={busy} onClick={onBackup}>Export backup</button><button className="danger-button" disabled={busy || !confirmed}><Trash2 size={15} />{busy ? 'Deleting…' : 'Delete book'}</button></div>
    </form>
  </Modal>;
}

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const groups: [string, [string, string][]][] = [
    ['Anywhere', [
      [`${modKey} K`, 'Find in your story'],
      [`${modKey} S`, 'Save now'],
      [`${modKey} .`, 'Toggle focus mode'],
      [`${modKey} /`, 'Show these shortcuts'],
      ['Esc', 'Leave focus mode or close a dialog'],
    ]],
    ['In the manuscript', [
      [`${modKey} B / I / U`, 'Bold, italic, underline'],
      [`${modKey} Z`, 'Undo'],
      [`${modKey} Shift Z`, 'Redo'],
      [`${modKey} Enter`, 'Insert a page break'],
      ['Enter on a link', 'Open the linked article'],
    ]],
    ['In search', [
      ['↑ / ↓', 'Choose a result'],
      ['Enter', 'Open it'],
    ]],
  ];
  return <Modal title="Keyboard shortcuts" onClose={onClose}>
    <div className="shortcut-groups">{groups.map(([heading, rows]) => <section key={heading}><h3>{heading}</h3><dl>{rows.map(([keys, action]) => <div key={keys}><dt><kbd>{keys}</kbd></dt><dd>{action}</dd></div>)}</dl></section>)}</div>
  </Modal>;
}
