import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, LoaderCircle } from 'lucide-react';
import Workspace from './App';
import { NewBookDialog } from './components/ProjectPicker';
import { bookId, loadBooks, persistBook, readDraft, rememberBook, type Book } from './lib/projects';
import type { Project } from './types';

export default function LibraryApp() {
  const [books, setBooks] = useState<Book[]>([]);
  const [activeId, setActiveId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [creating, setCreating] = useState(false);
  const loadGeneration = useRef(0);
  const load = useCallback(async () => {
    const generation = ++loadGeneration.current;
    setLoading(true); setError('');
    try {
      const result = await loadBooks();
      if (generation !== loadGeneration.current) return;
      setBooks(result.books); setActiveId(result.activeId); setWarning(result.warning ?? '');
      if (result.activeId) rememberBook(result.activeId);
    } catch (cause) { if (generation === loadGeneration.current) setError(cause instanceof Error ? cause.message : 'Your books could not be opened.'); }
    finally { if (generation === loadGeneration.current) setLoading(false); }
  }, []);
  // One request per mount; legacy migration is also idempotent on disk.
  useEffect(() => { void load(); }, [load]);
  const save = useCallback(async (id: string, project: Project) => {
    await persistBook(id, project);
    setBooks(previous => previous.map(book => book.id === id ? { id, project } : book));
  }, []);
  const select = (id: string) => { rememberBook(id); setActiveId(id); };
  const create = async (project: Project) => {
    const id = bookId(project.title);
    await persistBook(id, project, true);
    setBooks(previous => [...previous, { id, project }]);
    setCreating(false); select(id);
  };
  const active = books.find(book => book.id === activeId);
  if (loading) return <main className="library-loading"><LoaderCircle className="spin" size={28} /><p>Opening your books…</p></main>;
  if (!active) return <main className="library-loading"><BookOpen size={36} /><h1>Your book library</h1><p role="status">{error || warning || 'A place for every story you want to tell.'}</p><button className="review-button" onClick={() => void load()}>Try again</button>{!error && <button className="secondary-button" onClick={() => setCreating(true)}>New book</button>}{creating && <NewBookDialog onCreate={create} onClose={() => setCreating(false)} />}</main>;
  return <Workspace key={active.id} books={books} activeId={active.id} initialProject={readDraft(active.id) ?? active.project} initialWarning={warning} onSave={save} onSelect={select} onCreate={create} onReload={(id, project) => setBooks(previous => previous.map(book => book.id === id ? { id, project } : book))} />;
}
