import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Search, Settings2, Trash2, Upload } from 'lucide-react';
import { wordCount } from '../lib/continuity';
import { newBook, type Book } from '../lib/projects';
import type { Project } from '../types';
import { Modal } from './Modal';
import './ProjectPicker.css';

const coverColors = [
  { name: 'Forest', value: '#36574a' },
  { name: 'Plum', value: '#6e5063' },
  { name: 'Slate', value: '#536980' },
  { name: 'Clay', value: '#966b49' },
  { name: 'Indigo', value: '#5f657e' },
  { name: 'Ochre', value: '#a18a4c' },
];

function defaultCoverColor(id: string) {
  // Keep the colors of existing books stable as new swatches are added.
  return coverColors[Array.from(id).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 5].value;
}

export function BookCover({ id, color }: { id: string; color?: string }) {
  return <span className="library-book-cover" style={{ backgroundColor: color ?? defaultCoverColor(id) }} aria-hidden="true" />;
}

function CoverColorPicker({ color, onChange, disabled = false }: { color: string; onChange: (color: string) => void; disabled?: boolean }) {
  return <fieldset className="cover-color-picker" disabled={disabled}>
    <legend>Book color</legend>
    <div className="cover-color-options">
      {coverColors.map(swatch => <button key={swatch.value} type="button" className="cover-color-swatch" style={{ backgroundColor: swatch.value }} aria-label={`${swatch.name} book color`} title={swatch.name} aria-pressed={color.toLowerCase() === swatch.value} onClick={() => onChange(swatch.value)} />)}
      <label className="cover-color-custom" title="Choose a custom book color"><input type="color" aria-label="Custom book color" value={color} onChange={event => onChange(event.target.value)} /><span>Custom</span></label>
    </div>
  </fieldset>;
}

export function ProjectPicker({ books, activeId, project, busy, onSelect, onNew, onImport, onEditDetails, onDelete, onColorChange }: {
  books: Book[]; activeId: string; project: Project; busy: boolean;
  onSelect: (id: string) => void; onNew: () => void; onImport: () => void; onEditDetails: () => void; onDelete: () => void;
  onColorChange: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const close = () => { setOpen(false); setQuery(''); };
  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const outside = (event: PointerEvent) => { if (!wrapper.current?.contains(event.target as Node)) close(); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const filtered = books.filter(book => `${book.project.title} ${book.project.subtitle}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="project-picker" ref={wrapper} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
  }} onKeyDown={event => {
    if (!open) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); trigger.current?.focus(); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const buttons = Array.from(wrapper.current?.querySelectorAll<HTMLButtonElement>('.book-menu button:not(:disabled)') ?? []);
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = index === -1 ? (event.key === 'ArrowDown' ? 0 : buttons.length - 1) : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next]?.focus();
    }
  }}>
    <button ref={trigger} className={`project-switch ${open ? 'is-open' : ''}`} aria-label={`Switch book, current book: ${project.title}`} aria-haspopup="dialog" aria-expanded={open} aria-controls="book-menu" disabled={busy} onClick={() => { if (open) close(); else setOpen(true); }}>
      <BookCover color={project.coverColor} id={activeId} /><span className="project-switch-title"><strong>{project.title}</strong><small>Your writing projects</small></span><ChevronDown size={15} />
    </button>
    {open && <div className="book-menu" id="book-menu" role="dialog" aria-label="Your books">
      <div className="book-menu-heading"><span>YOUR BOOKS</span><span>{books.length}</span></div>
      <label className="book-search"><Search size={15} /><input ref={search} aria-label="Find a book" placeholder="Find a book…" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="book-menu-list">{filtered.map(book => {
        const current = book.id === activeId;
        const data = current ? project : book.project;
        const words = data.scenes.reduce((sum, scene) => sum + wordCount(scene.html), 0);
        return <button key={book.id} className={`book-option ${current ? 'current' : ''}`} aria-current={current ? 'true' : undefined} onClick={() => { close(); trigger.current?.focus(); onSelect(book.id); }}>
          <BookCover color={data.coverColor} id={book.id} /><span className="book-option-copy"><strong>{data.title}</strong><span>{data.subtitle || 'A story waiting to be told'}</span><small>{data.scenes.length} {data.scenes.length === 1 ? 'chapter' : 'chapters'} · {words.toLocaleString()} words</small></span>{current && <Check size={17} aria-label="Current book" />}
        </button>;
      })}{!filtered.length && <p className="book-no-results">No books match “{query}”.</p>}</div>
      <div className="book-menu-color"><CoverColorPicker color={project.coverColor ?? defaultCoverColor(activeId)} onChange={onColorChange} disabled={busy} /></div>
      <div className="book-menu-actions"><button onClick={() => { close(); onNew(); }}><Plus size={17} />New book</button><button onClick={() => { close(); onImport(); }}><Upload size={16} />Import book</button><button onClick={() => { close(); onEditDetails(); }}><Settings2 size={16} />Book details</button><button className="book-menu-delete" onClick={() => { close(); onDelete(); }}><Trash2 size={16} />Delete book</button></div>
    </div>}
  </div>;
}

export function NewBookDialog({ onCreate, onClose }: { onCreate: (project: Project) => Promise<void>; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [coverColor, setCoverColor] = useState(coverColors[0].value);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const titleInput = useRef<HTMLInputElement>(null);
  useEffect(() => { titleInput.current?.focus(); }, []);
  return <Modal title="Begin a new book" onClose={() => { if (!busy) onClose(); }}>
    <form className="bible-form modal-form" onSubmit={async event => {
      event.preventDefault(); if (!title.trim() || busy) return;
      setBusy(true); setError('');
      try { await onCreate({ ...newBook(title, subtitle), coverColor }); }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'Your book could not be created.'); setBusy(false); }
    }}>
      <p className="form-intro">A fresh manuscript, a world of its own. Your other books will be here whenever you need them.</p>
      <label>Book title<input ref={titleInput} autoFocus required maxLength={160} placeholder="What will your story be called?" value={title} onChange={event => setTitle(event.target.value)} disabled={busy} /></label>
      <label>Subtitle <span className="label-hint">Optional · a byline or a little about your story</span><input maxLength={240} placeholder="A novel by you" value={subtitle} onChange={event => setSubtitle(event.target.value)} disabled={busy} /></label>
      <CoverColorPicker color={coverColor} onChange={setCoverColor} disabled={busy} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>Cancel</button><button className="review-button" disabled={busy || !title.trim()}><Plus size={16} />{busy ? 'Creating…' : 'Create book'}</button></div>
    </form>
  </Modal>;
}
