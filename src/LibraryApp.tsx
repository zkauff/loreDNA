import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, LoaderCircle } from 'lucide-react';
import Workspace from './App';
import { NewBookDialog } from './components/ProjectPicker';
import { createBook, deleteBook, loadBooks, persistBook, readDraft, rememberBook, type Book } from './lib/projects';
import { loadUserTemplates, saveUserTemplates, type UserTemplates } from './lib/userTemplates';
import type { ArticleTemplate, Project } from './types';

export default function LibraryApp() {
  const [books, setBooks] = useState<Book[]>([]);
  const [activeId, setActiveId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [creating, setCreating] = useState(false);
  const [userTemplates, setUserTemplates] = useState<ArticleTemplate[]>([]);
  const savedTemplates = useRef<UserTemplates | null>(null);
  const loadGeneration = useRef(0);
  const acceptTemplates = (latest: UserTemplates) => { savedTemplates.current = latest; setUserTemplates(latest.templates); };
  const refreshTemplates = useCallback(async () => acceptTemplates(await loadUserTemplates()), []);
  const changeTemplates = useCallback(async (change: (templates: ArticleTemplate[]) => ArticleTemplate[]) => {
    if (!savedTemplates.current) await refreshTemplates();
    const { templates, revision } = savedTemplates.current!;
    try { acceptTemplates(await saveUserTemplates(change(templates), revision)); }
    catch (error) {
      // Show what is really saved, so a retry after a conflict starts from the latest list.
      await refreshTemplates().catch(() => {});
      throw error;
    }
  }, [refreshTemplates]);
  const load = useCallback(async () => {
    const generation = ++loadGeneration.current;
    setLoading(true); setError('');
    try {
      const result = await loadBooks();
      // Writing does not depend on shared templates, so a problem with them is only a warning.
      const templateWarning = await refreshTemplates().then(() => '', cause => cause instanceof Error ? cause.message : 'The templates for all your books could not be opened.');
      if (generation !== loadGeneration.current) return;
      setBooks(result.books); setActiveId(result.activeId); setWarning([result.warning, templateWarning].filter(Boolean).join(' '));
      if (result.activeId) rememberBook(result.activeId);
    } catch (cause) { if (generation === loadGeneration.current) setError(cause instanceof Error ? cause.message : 'Your books could not be opened.'); }
    finally { if (generation === loadGeneration.current) setLoading(false); }
  }, [refreshTemplates]);
  // One request per mount; legacy migration is also idempotent in the database.
  useEffect(() => { void load(); }, [load]);
  const save = useCallback(async (id: string, project: Project) => {
    await persistBook(id, project);
    setBooks(previous => previous.map(book => book.id === id ? { id, project } : book));
  }, []);
  const select = (id: string) => { rememberBook(id); setActiveId(id); };
  const create = async (project: Project) => {
    const id = await createBook(project, books.map(book => book.id));
    setBooks(previous => [...previous, { id, project }]);
    setCreating(false); select(id);
  };
  const remove = async (id: string) => {
    await deleteBook(id);
    const index = books.findIndex(book => book.id === id);
    const remaining = books.filter(book => book.id !== id);
    const next = remaining[Math.min(index, remaining.length - 1)];
    setBooks(previous => previous.filter(book => book.id !== id));
    if (next) select(next.id); else { setActiveId(''); document.title = 'loreDNA · Your books'; }
  };
  const active = books.find(book => book.id === activeId);
  if (loading) return <main className="library-loading"><LoaderCircle className="spin" size={28} /><p>Opening your books…</p></main>;
  if (!active) return <main className="library-loading"><BookOpen size={36} /><h1>Your book library</h1><p role="status">{error || warning || 'A place for every story you want to tell.'}</p>{(error || warning) && <button className="review-button" onClick={() => void load()}>Try again</button>}{!error && <button className={warning ? 'secondary-button' : 'review-button'} onClick={() => setCreating(true)}>New book</button>}{creating && <NewBookDialog onCreate={create} onClose={() => setCreating(false)} />}</main>;
  return <Workspace key={active.id} books={books} activeId={active.id} initialProject={readDraft(active.id) ?? active.project} initialWarning={warning} userTemplates={userTemplates} onRefreshTemplates={refreshTemplates} onChangeTemplates={changeTemplates} onSave={save} onSelect={select} onCreate={create} onDelete={remove} onReload={(id, project) => setBooks(previous => previous.map(book => book.id === id ? { id, project } : book))} />;
}
