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
      <p className="form-intro">Rename this book or change its subtitle. Its chapters, story bible and file stay the same.</p>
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
