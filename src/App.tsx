import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, BookMarked, Search, ChevronDown, ChevronRight, PanelLeftOpen, Maximize2, Minimize2, Sparkles, FileText, MapPin, Users, KeyRound, Orbit, Check, CheckCheck, Download, Upload, RotateCcw, X, Link2, Clock3, Leaf, Pencil, Library, AlertTriangle, CircleHelp, LoaderCircle, ExternalLink, Layers, Copy, Plus, Trash2, Keyboard, ArrowLeft, ArrowRight, Settings2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { FolderInput, Pin } from 'lucide-react';
import { seedProject } from './data';
import { ManuscriptEditor } from './components/ManuscriptEditor';
import { Modal } from './components/Modal';
import { ChapterDialog } from './components/ChapterDialog';
import { AiSettingsDialog, useAiStatus } from './components/AiSettings';
import { reviewContinuityWithAi } from './lib/ai';
import { continuityBatches, toReviewFindings } from './lib/aiContinuity';
import { addChapter, deleteChapter, moveChapter, newChapterId, reorderChapter, updateChapter, type ChapterDetails } from './lib/chapters';
import { articleDeletionImpact, deleteArticle } from './lib/articleDeletion';
import { searchProject } from './lib/search';
import { readWorkspaceState, writeWorkspaceState } from './lib/workspaceState';
import { BookDetailsDialog, DeleteArticleDialog, DeleteBookDialog, ShortcutsDialog, modKey } from './components/WorkspaceDialogs';
import { ArticleCreateMenu, ArticleEditor, NewArticleDialog, TemplateManager } from './components/ArticleTools';
import { BibleBreadcrumbs, BibleContext, BibleNavigator, MoveArticleDialog } from './components/BibleNavigator';
import { moveArticle, sortedArticles } from './lib/bibleOrganization';
import { getTemplates, putTemplate, templateFromArticle, visibleTemplates, withoutReplacedStarters, type TemplateScope } from './lib/articles';
import { linkProjectArticles } from './lib/articleLinks';
import { analyzeContinuity, projectFingerprint, wordCount, sceneReferencesArticle } from './lib/continuity';
import { downloadProject, downloadManuscript, parseProjectJson } from './lib/storage';
import { cacheDraft, readDraft, reloadSavedBook, type Book } from './lib/projects';
import { NewBookDialog, ProjectPicker } from './components/ProjectPicker';
import type { Article, ArticleTemplate, Evidence, Project, Review } from './types';

const ManuscriptPageView = lazy(() => import('./components/ManuscriptPageView').then(module => ({ default: module.ManuscriptPageView })));

const kindIcon: Record<string, LucideIcon> = { Character: Users, Place: MapPin, Location: MapPin, Object: KeyRound, 'World rule': Orbit, Relationship: Link2, Spell: Sparkles };

export default function App({ books, activeId, initialProject, initialWarning, userTemplates, onRefreshTemplates, onChangeTemplates, onSave, onSelect, onCreate, onDelete, onReload }: {
  books: Book[]; activeId: string; initialProject: Project; initialWarning?: string;
  onSave: (id: string, project: Project) => Promise<void>; onSelect: (id: string) => void; onCreate: (project: Project) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onReload: (id: string, project: Project) => void;
  userTemplates: ArticleTemplate[]; onRefreshTemplates: () => Promise<void>;
  onChangeTemplates: (change: (templates: ArticleTemplate[]) => ArticleTemplate[]) => Promise<void>;
}) {
  const [initial] = useState(() => ({ project: initialProject, warning: initialWarning, recovered: Boolean(readDraft(activeId)), place: readWorkspaceState(activeId, initialProject) }));
  const [newBookOpen, setNewBookOpen] = useState(false);
  const [changingBook, setChangingBook] = useState(false);
  const [importMode, setImportMode] = useState<'replace' | 'add'>('replace');
  const [project, setProject] = useState<Project>(initial.project);
  const [projectGeneration, setProjectGeneration] = useState(0);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const savedJson = useRef(initial.recovered ? '' : JSON.stringify(initial.project));
  const pendingSaves = useRef(0);
  const [view, setView] = useState<'manuscript' | 'bible'>(initial.place.view);
  const [selectedSceneId, setSelectedSceneId] = useState(initial.place.sceneId);
  const [articleId, setArticleId] = useState(initial.place.articleId);
  const [inspector, setInspector] = useState<'context' | 'review'>('context');
  const [focusMode, setFocusMode] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bookMode, setBookMode] = useState<'continuous' | 'chapter'>(initial.place.bookMode);
  const [reviewScope, setReviewScope] = useState<'book' | 'chapter'>('book');
  const [review, setReview] = useState<Review | null>(null);
  const [checking, setChecking] = useState(false);
  const reviewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reviewAbort = useRef<AbortController | null>(null);
  const [reviewProgress, setReviewProgress] = useState('');
  const [aiReview, setAiReview] = useState(() => { try { return localStorage.getItem('loredna.aiReview') === 'on'; } catch { return false; } });
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const ai = useAiStatus();
  const aiReady = !!ai.status?.configured;
  const [showIntentional, setShowIntentional] = useState(false);
  const [focusEvidence, setFocusEvidence] = useState<{ sceneId: string; quote: string; key: number } | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchIndex, setSearchIndex] = useState(0);
  const [bookDetailsOpen, setBookDetailsOpen] = useState(false);
  const [deleteBookOpen, setDeleteBookOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [deletingArticleId, setDeletingArticleId] = useState<string | null>(null);
  const [draggedChapter, setDraggedChapter] = useState<string | null>(null);
  const [chapterDrop, setChapterDrop] = useState<number | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [pageViewOpen, setPageViewOpen] = useState(false);
  const [reloadOpen, setReloadOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [editArticle, setEditArticle] = useState(false);
  const [newArticleOpen, setNewArticleOpen] = useState(false);
  // null: closed; 'new': creating; otherwise the id of the chapter being edited.
  const [chapterDialog, setChapterDialog] = useState<string | null>(null);
  const [creationTemplate, setCreationTemplate] = useState<ArticleTemplate>();
  const [creationParentId, setCreationParentId] = useState<string | null>(null);
  const [movingArticleId, setMovingArticleId] = useState<string | null>(null);
  const [bibleQuery, setBibleQuery] = useState('');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templateSeed, setTemplateSeed] = useState<ArticleTemplate>();
  const [articleDirty, setArticleDirty] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null);
  const [notice, setNoticeState] = useState<{ text: string; tone: 'info' | 'error' }>(() => initial.warning ? { text: initial.warning, tone: 'error' } : { text: initial.recovered ? 'Recovered your latest unsaved changes. Saving them to this book.' : '', tone: 'info' });
  /** Errors stay until dismissed and offer recovery; confirmations fade on their own. */
  const setNotice = (text: string, tone: 'info' | 'error' = 'info') => setNoticeState({ text, tone });
  const [pendingImport, setPendingImport] = useState<Project | null>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const currentProject = useRef(project);
  currentProject.current = project;

  const templates = useMemo(() => visibleTemplates(project, userTemplates), [project.templates, userTemplates]);
  const scene = project.scenes.find(s => s.id === selectedSceneId) || project.scenes[0];
  const article = project.articles.find(a => a.id === articleId) || project.articles[0];
  const words = useMemo(() => project.scenes.reduce((sum, s) => sum + wordCount(s.html), 0), [project.scenes]);
  const [sessionStartWords] = useState(words);
  const sessionWords = words - sessionStartWords;
  const sceneWords = useMemo(() => scene ? wordCount(scene.html) : 0, [scene?.html]);
  const sceneIndex = project.scenes.findIndex(s => s.id === scene.id);
  const fingerprint = useMemo(() => projectFingerprint(project), [project]);
  const stale = Boolean(review && review.fingerprint !== fingerprint);
  const activeFindings = review?.findings.filter(f => !review.dismissedIds.includes(f.id)) || [];
  const displayedFindings = review?.findings.filter(f => showIntentional || !review.dismissedIds.includes(f.id)) || [];
  const mentions = (a: Article) => project.scenes.filter(s => sceneReferencesArticle(s, a));
  const sceneArticles = project.articles.filter(a => sceneReferencesArticle(scene, a));
  const subpages = article ? sortedArticles(project.articles.filter(a => a.parentId === article.id)) : [];
  const incomingLinks = article ? project.articles.filter(a => a.id !== article.id && a.relatedIds.includes(article.id) && !article.relatedIds.includes(a.id)) : [];
  const movingArticle = project.articles.find(a => a.id === movingArticleId);
  const deletingArticle = project.articles.find(a => a.id === deletingArticleId);

  useEffect(() => { document.title = `loreDNA · ${project.title}`; }, [project.title]);
  useEffect(() => { writeWorkspaceState(activeId, { view, sceneId: scene.id, articleId: article?.id ?? '', bookMode }); }, [activeId, view, scene.id, article?.id, bookMode]);
  useEffect(() => {
    // Return to the chapter the author was last working in.
    if (initial.place.view !== 'manuscript' || initial.place.bookMode !== 'continuous' || initial.place.sceneId === initial.project.scenes[0].id) return;
    const timer = setTimeout(() => document.getElementById(`scene-${initial.place.sceneId}`)?.scrollIntoView({ block: 'start' }), 120);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!notice.text || notice.tone === 'error') return;
    const timer = setTimeout(() => setNoticeState(current => current === notice ? { text: '', tone: 'info' } : current), 7000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (view === 'bible') {
      document.getElementById('document-pane')?.scrollTo({ top: 0 });
      if (window.matchMedia('(max-width: 720px)').matches) window.scrollTo({ top: 0 });
    }
  }, [view, articleId, editArticle]);

  async function flushProject() {
    const raw = currentProject.current;
    if (JSON.stringify(raw) === savedJson.current && pendingSaves.current === 0) return;
    const current = linkProjectArticles(raw);
    const json = JSON.stringify(current);
    cacheDraft(activeId, current);
    if (current !== raw) { currentProject.current = current; setProject(current); }
    setSaveState('saving');
    pendingSaves.current++;
    try {
      await onSave(activeId, current);
      savedJson.current = json;
      if (JSON.stringify(currentProject.current) === json) setSaveState('saved');
    } catch (error) {
      setSaveState('error');
      setNotice(error instanceof Error ? error.message : 'This book could not be saved. Export a backup to keep your work.', 'error');
      throw error;
    } finally { pendingSaves.current--; }
  }
  useEffect(() => {
    const preserve = () => {
      if (JSON.stringify(currentProject.current) !== savedJson.current || pendingSaves.current > 0) cacheDraft(activeId, currentProject.current);
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (JSON.stringify(currentProject.current) !== savedJson.current || pendingSaves.current > 0) { preserve(); event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('pagehide', preserve);
    window.addEventListener('beforeunload', beforeUnload);
    return () => { window.removeEventListener('pagehide', preserve); window.removeEventListener('beforeunload', beforeUnload); };
  }, []);
  useEffect(() => {
    if (JSON.stringify(project) === savedJson.current && pendingSaves.current === 0) return;
    cacheDraft(activeId, project);
    setSaveState('saving');
    const timer = setTimeout(() => { void flushProject().catch(() => {}); }, 300);
    return () => clearTimeout(timer);
  }, [project]);

  async function switchBook(id: string) {
    if (id === activeId || changingBook) return;
    setChangingBook(true);
    try { await flushProject(); onSelect(id); }
    catch { /* Keep this book open, with its draft intact. */ }
    finally { setChangingBook(false); }
  }
  async function loadLatest() {
    try {
      if (pendingSaves.current) throw new Error('Wait for the current save to finish, then try again.');
      const latest = await reloadSavedBook(activeId);
      savedJson.current = JSON.stringify(latest); currentProject.current = latest;
      setProject(latest); setProjectGeneration(g => g + 1); setSelectedSceneId(latest.scenes[0].id);
      setArticleId(latest.articles[0]?.id ?? ''); cancelReview(); setReview(null); setChecking(false); setEditArticle(false); setArticleDirty(false);
      setSaveState('saved'); setNotice('Loaded the latest saved book.'); setReloadOpen(false); onReload(activeId, latest);
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : 'The saved book could not be opened.', 'error'); }
  }
  async function createBook(next: Project) {
    setChangingBook(true);
    try { await flushProject(); await onCreate(next); }
    finally { setChangingBook(false); }
  }
  async function deleteBook() {
    setChangingBook(true);
    try {
      // Settle any autosave first. If it fails, the deletion reports the same problem or no longer needs it.
      await flushProject().catch(() => {});
      await onDelete(activeId);
    } finally { setChangingBook(false); }
  }
  const flushRef = useRef(flushProject);
  flushRef.current = flushProject;
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'k') { e.preventDefault(); setSearchOpen(open => !open); }
      else if (mod && key === 's' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        void flushRef.current().catch(() => {});
      }
      else if (mod && e.key === '.') { e.preventDefault(); setFocusMode(f => !f); }
      else if (mod && e.key === '/') { e.preventDefault(); setShortcutsOpen(open => !open); }
      // A dialog handles its own Escape; leave the workspace layout alone underneath it.
      else if (e.key === 'Escape' && !document.querySelector('dialog[open]')) { setFocusMode(false); setSidebarOpen(false); }
    };
    window.addEventListener('keydown', keydown);
    return () => { window.removeEventListener('keydown', keydown); if (reviewTimer.current) clearTimeout(reviewTimer.current); reviewAbort.current?.abort(); };
  }, []);

  function requestNavigation(action: () => void) {
    if (articleDirty) setPendingNavigation(() => action);
    else action();
  }
  function jumpToScene(id: string, quote?: string) {
    requestNavigation(() => {
    setEditArticle(false); setView('manuscript'); setSelectedSceneId(id); setSidebarOpen(false);
    if (quote) setFocusEvidence(previous => ({ sceneId: id, quote, key: (previous?.key ?? 0) + 1 }));
    else { setFocusEvidence(null); requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`scene-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))); }
    });
  }
  function openArticle(id: string, full = false) {
    requestNavigation(() => {
    setArticleId(id); setInspector('context'); setEditArticle(false);
    if (full) { setView('bible'); setSidebarOpen(false); }
    else if (window.matchMedia('(max-width: 720px)').matches) requestAnimationFrame(() => document.querySelector('.inspector')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    });
  }
  function openEvidence(evidence: Evidence) {
    if (evidence.sceneId) jumpToScene(evidence.sceneId, evidence.quote);
    else if (evidence.articleId) requestNavigation(() => { setArticleId(evidence.articleId!); setView('bible'); setEditArticle(false); });
  }
  function changeScene(id: string, html: string) {
    setProject(p => ({ ...p, scenes: p.scenes.map(s => s.id === id ? { ...s, html } : s) }));
  }
  function startArticle(template?: ArticleTemplate, parentId: string | null = null) {
    requestNavigation(() => { setEditArticle(false); setCreationTemplate(template); setCreationParentId(parentId); setNewArticleOpen(true); setSidebarOpen(false); });
  }
  function saveChapter(details: ChapterDetails) {
    if (chapterDialog === 'new') {
      const id = newChapterId(project.scenes, scene.id);
      setProject(p => ({ ...p, scenes: addChapter(p.scenes, id, details, scene.id) }));
      jumpToScene(id);
    } else if (chapterDialog) setProject(p => ({ ...p, scenes: updateChapter(p.scenes, chapterDialog, details) }));
    setChapterDialog(null);
  }
  function removeChapter(id: string) {
    const index = project.scenes.findIndex(s => s.id === id);
    const remaining = deleteChapter(project.scenes, id);
    if (remaining === project.scenes) return;
    // Findings may cite the removed chapter, so discard the whole review.
    cancelReview();
    setReview(null); setChecking(false); setFocusEvidence(null);
    setProject(p => ({ ...p, scenes: deleteChapter(p.scenes, id) }));
    setSelectedSceneId(remaining[Math.min(index, remaining.length - 1)].id);
    setChapterDialog(null);
  }
  function addArticle(created: Article) {
    setProject(p => ({ ...p, articles: [...p.articles, creationParentId ? { ...created, parentId: creationParentId } : created] }));
    setArticleId(created.id); setView('bible'); setInspector('context'); setNewArticleOpen(false); setEditArticle(true); setArticleDirty(false); setFocusMode(false);
    setBibleQuery('');
  }
  function pinArticle(id: string) {
    requestNavigation(() => {
      setEditArticle(false); setArticleDirty(false);
      setProject(p => ({ ...p, articles: p.articles.map(a => a.id === id ? { ...a, pinned: !a.pinned } : a) }));
    });
  }
  function relocateArticle(id: string, parentId: string | null) {
    requestNavigation(() => {
      try {
        const next = moveArticle(currentProject.current.articles, id, parentId);
        setProject(p => ({ ...p, articles: next }));
        setMovingArticleId(null); setEditArticle(false); setArticleDirty(false);
      } catch (cause) { setNotice(cause instanceof Error ? cause.message : 'This page could not be moved.', 'error'); }
    });
  }
  function openTemplates(seed?: ArticleTemplate) {
    setTemplateSeed(seed); setTemplatesOpen(true);
    // Another tab may have changed them. Saving reports a problem if this fails.
    void onRefreshTemplates().catch(() => {});
  }
  const manageTemplates = () => openTemplates();
  function saveAsTemplate() { if (article) openTemplates(templateFromArticle(article)); }
  function changeBookTemplates(change: (templates: ArticleTemplate[]) => ArticleTemplate[]) {
    const next = { ...currentProject.current, templates: change(getTemplates(currentProject.current)) };
    currentProject.current = next; setProject(next);
  }
  async function deleteTemplate(id: string, scope: TemplateScope) {
    const remove = (templates: ArticleTemplate[]) => templates.filter(t => t.id !== id);
    if (scope === 'user') await onChangeTemplates(remove); else changeBookTemplates(remove);
  }
  /** `movedFrom` is the template this one replaces in the other scope. It is removed only once the new copy is saved. */
  async function saveTemplate(template: ArticleTemplate, scope: TemplateScope, movedFrom?: { id: string; scope: TemplateScope }) {
    if (scope === 'user') await onChangeTemplates(templates => putTemplate(templates, template));
    else changeBookTemplates(templates => putTemplate(withoutReplacedStarters(templates, [template]), template));
    if (!movedFrom) return;
    if (scope === 'book') await flushProject();
    await deleteTemplate(movedFrom.id, movedFrom.scope);
  }
  function cancelReview() {
    if (reviewTimer.current) clearTimeout(reviewTimer.current);
    reviewTimer.current = null;
    reviewAbort.current?.abort();
    reviewAbort.current = null;
    setReviewProgress('');
  }
  function toggleAiReview(on: boolean) {
    setAiReview(on);
    try { localStorage.setItem('loredna.aiReview', on ? 'on' : 'off'); } catch { /* preference only */ }
  }
  function runReview() {
    cancelReview();
    setInspector('review'); setFocusMode(false); setChecking(true);
    const scrollToReview = () => { if (window.matchMedia('(max-width: 720px)').matches) requestAnimationFrame(() => document.querySelector('.inspector')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };
    scrollToReview();
    const snapshot = structuredClone(project);
    const ids = reviewScope === 'book' ? project.scenes.map(s => s.id) : [scene.id];
    const withAi = aiReview && aiReady;
    const controller = new AbortController();
    reviewAbort.current = controller;
    reviewTimer.current = setTimeout(async () => {
      let findings = analyzeContinuity(snapshot, ids);
      let aiInfo: Review['ai'];
      if (withAi) {
        const batches = continuityBatches(snapshot, ids);
        aiInfo = { model: ai.status!.model, requests: batches.length, completed: 0 };
        for (const [index, batch] of batches.entries()) {
          setReviewProgress(batches.length > 1 ? `Asking the AI reviewer · part ${index + 1} of ${batches.length}` : 'Asking the AI reviewer…');
          try {
            const results = await reviewContinuityWithAi(batch, controller.signal);
            findings = [...findings, ...toReviewFindings(snapshot, results, findings)];
            aiInfo.completed++;
          } catch (cause) {
            if (controller.signal.aborted) return;
            aiInfo.error = cause instanceof Error ? cause.message : 'The AI review failed.';
            break;
          }
        }
      }
      if (controller.signal.aborted) return;
      reviewAbort.current = null; reviewTimer.current = null;
      setReview({ fingerprint: projectFingerprint(snapshot), checkedAt: new Date().toISOString(), sceneIds: ids, findings, dismissedIds: [], ai: aiInfo });
      setChecking(false); setReviewProgress(''); setShowIntentional(false);
      scrollToReview();
    }, withAi ? 0 : 450);
  }
  function stopReview() { cancelReview(); setChecking(false); }
  function resetDemo() {
    cancelReview();
    setProjectGeneration(generation => generation + 1);
    setEditArticle(false); setArticleDirty(false);
    const fresh = structuredClone(seedProject);
    setProject(fresh); setReview(null); setChecking(false); setArticleId(fresh.articles[0].id); setSelectedSceneId(fresh.scenes[0].id); setView('manuscript'); setInspector('context'); setResetOpen(false); setNotice('Sample restored in this book. Your other books are unchanged.');
    currentProject.current = fresh;
  }
  async function readBackup(file?: File) {
    if (!file) return;
    try {
      if (file.size > 10_000_000) throw new Error('This prototype supports backups up to 10 MB.');
      const imported = parseProjectJson(await file.text());
      if (!imported) throw new Error('That file is not a valid loreDNA project backup.');
      setPendingImport(imported); setExportOpen(false);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'The backup could not be read.', 'error'); }
    if (importInput.current) importInput.current.value = '';
  }
  async function restoreBackup() {
    if (!pendingImport) return;
    if (importMode === 'add') {
      try { await createBook(pendingImport); setPendingImport(null); }
      catch (error) { setPendingImport(null); setNotice(error instanceof Error ? error.message : 'The book could not be imported.', 'error'); }
      return;
    }
    setProjectGeneration(generation => generation + 1);
    cancelReview();
    setEditArticle(false); setArticleDirty(false);
    setProject(pendingImport); setSelectedSceneId(pendingImport.scenes[0].id); setArticleId(pendingImport.articles[0]?.id ?? ''); setReview(null); setChecking(false); setView('manuscript'); setInspector('context'); setFocusEvidence(null); setPendingImport(null); setNotice('Project backup restored in this book. Your other books are unchanged.');
  }
  const searchResults = useMemo(() => searchProject(project, query), [project, query]);
  const activeSearchIndex = Math.min(searchIndex, Math.max(0, searchResults.length - 1));
  function closeSearch() { setSearchOpen(false); setQuery(''); setSearchIndex(0); }
  function openSearchResult(result: (typeof searchResults)[number]) {
    if (result.type === 'scene') jumpToScene(result.id, result.quote); else openArticle(result.id, true);
    closeSearch();
  }
  function removeArticle(id: string) {
    const target = currentProject.current.articles.find(a => a.id === id);
    if (!target) return;
    const next = deleteArticle(currentProject.current, id);
    const fallback = next.articles.find(a => a.id === target.parentId) ?? sortedArticles(next.articles)[0];
    setProject(next); setArticleId(fallback?.id ?? ''); setEditArticle(false); setArticleDirty(false); setDeletingArticleId(null);
    setFocusEvidence(null);
    setNotice(`Deleted “${target.name}”.`);
  }
  function dropChapter(id: string, index: number) {
    setProject(p => ({ ...p, scenes: reorderChapter(p.scenes, id, index) }));
    setDraggedChapter(null); setChapterDrop(null);
  }

  return <div inert={changingBook} className={`app-shell ${view === 'bible' ? 'bible-workspace' : ''} ${focusMode ? 'focus-mode' : ''} ${sidebarOpen ? 'sidebar-visible' : ''}`}>
    {sidebarOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><BookOpen size={23} strokeWidth={1.5} /></span><span>loreDNA<span className="brand-period">.</span></span><button className="icon-button mobile-only" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}><X size={18} /></button></div>
      <ProjectPicker onColorChange={coverColor => setProject(p => ({ ...p, coverColor }))} books={books} activeId={activeId} project={project} busy={changingBook} onSelect={id => requestNavigation(() => { void switchBook(id); })} onNew={() => requestNavigation(() => { setEditArticle(false); setNewBookOpen(true); })} onImport={() => requestNavigation(() => { setImportMode('add'); importInput.current?.click(); })} onEditDetails={() => setBookDetailsOpen(true)} onDelete={() => setDeleteBookOpen(true)} />
      <button className="search-trigger" onClick={() => setSearchOpen(true)}><Search size={16} /><span>Find in your story</span><kbd>{modKey} K</kbd></button>
      <nav className="primary-nav" aria-label="Workspace"><button className={view === 'manuscript' ? 'active' : ''} onClick={() => requestNavigation(() => { setView('manuscript'); setEditArticle(false); setSidebarOpen(false); })}><BookOpen size={18} />Manuscript<span className="nav-count">{project.scenes.length}</span></button><button className={view === 'bible' ? 'active' : ''} onClick={() => { setView('bible'); setSidebarOpen(false); }}><Library size={18} />Story bible<span className="nav-count">{project.articles.length}</span></button></nav>
      <div className="sidebar-scroll">
        {view === 'manuscript' && <>
        <div className="section-label"><span>THE MANUSCRIPT</span><button className="icon-button" aria-label="Add chapter" title="Add chapter after the current one" onClick={() => requestNavigation(() => { setEditArticle(false); setSidebarOpen(false); setChapterDialog('new'); })}><Plus size={15} /></button></div>
        <div className="chapter-list" onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setChapterDrop(null); }}>{project.scenes.map((s, index) => <div className={`chapter-row ${draggedChapter === s.id ? 'dragging' : ''} ${chapterDrop === index ? 'drop-before' : ''} ${chapterDrop === index + 1 && index === project.scenes.length - 1 ? 'drop-after' : ''}`} key={s.id}
          draggable title="Drag to reorder"
          onDragStart={event => { event.dataTransfer.setData('application/x-loredna-chapter', s.id); event.dataTransfer.effectAllowed = 'move'; setDraggedChapter(s.id); }}
          onDragEnd={() => { setDraggedChapter(null); setChapterDrop(null); }}
          onDragOver={event => { if (!draggedChapter) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; const box = event.currentTarget.getBoundingClientRect(); setChapterDrop(event.clientY < box.top + box.height / 2 ? index : index + 1); }}
          onDrop={event => { event.preventDefault(); if (draggedChapter && chapterDrop !== null) dropChapter(draggedChapter, chapterDrop); else { setDraggedChapter(null); setChapterDrop(null); } }}><button className={`chapter-link ${view === 'manuscript' && s.id === scene.id ? 'selected' : ''}`} onClick={() => jumpToScene(s.id)}><span className="chapter-number">{String(s.chapter).padStart(2, '0')}</span><span><strong>{s.title}</strong><small>{wordCount(s.html).toLocaleString()} words</small></span>{s.id === scene.id && view === 'manuscript' && <span className="selection-dot" />}</button><button className="icon-button chapter-edit" aria-label={`Edit chapter ${s.chapter}: ${s.title}`} title="Chapter details, order, delete" onClick={() => { setSidebarOpen(false); setChapterDialog(s.id); }}><Pencil size={13} /></button></div>)}</div>
        </>}
        <div className="section-label bible-label"><span>YOUR STORY BIBLE</span><button className="icon-button" aria-label="Manage article templates" title="Manage templates" onClick={manageTemplates}><Layers size={15} /></button></div><ArticleCreateMenu templates={templates} onCreate={startArticle} onManage={manageTemplates} />
        <BibleNavigator key={`${activeId}-${projectGeneration}`} articles={project.articles} selectedId={view === 'bible' ? article?.id : undefined} bookId={activeId} query={bibleQuery} onQuery={setBibleQuery} onOpen={id => openArticle(id, true)} onPin={pinArticle} onMove={relocateArticle} />
      </div>
      <div className="sidebar-bottom"><div className="local-note"><Leaf size={16} /><span>Your words, your world.<small>Saved in your book library</small></span></div><button title="Export your writing" aria-label="Export your writing" className="icon-button" onClick={() => setExportOpen(true)}><Download size={17} /></button></div>
      <button className="reset-link" onClick={() => setResetOpen(true)}><RotateCcw size={12} /> Restore sample project</button>
    </aside>

    <div className="workspace">
      <header className="topbar"><div className="breadcrumbs"><button className="icon-button nav-toggle" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><PanelLeftOpen size={18} /></button><span>{project.title}</span><ChevronRight size={13} /><strong>{view === 'manuscript' ? 'Manuscript' : 'Story bible'}</strong></div><div className="topbar-actions"><span className={`save-status ${saveState}`} aria-live="polite" title={`Saves automatically · ${modKey} S saves now`}>{saveState === 'saved' ? <CheckCheck size={15} /> : saveState === 'saving' ? <LoaderCircle size={15} className="spin" /> : <AlertTriangle size={15} />}<span>{saveState === 'saved' ? 'Saved locally' : saveState === 'saving' ? 'Saving…' : 'Not saved'}</span></span><button className="icon-button shortcuts-button" title={`Keyboard shortcuts (${modKey} /)`} aria-label="Keyboard shortcuts" onClick={() => setShortcutsOpen(true)}><Keyboard size={17} /></button><button className="icon-button" title="AI settings" aria-label="AI settings" onClick={() => setAiSettingsOpen(true)}><KeyRound size={17} /></button><button className="icon-button" title={`${focusMode ? 'Exit focus mode' : 'Focus mode'} (${modKey} .)`} aria-label={focusMode ? 'Exit focus mode' : 'Focus mode'} aria-pressed={focusMode} onClick={() => setFocusMode(f => !f)}>{focusMode ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</button><button className="review-button" onClick={runReview} disabled={checking}>{checking ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}<span>{checking ? 'Checking…' : 'Check continuity'}</span></button></div></header>
      {notice.text && <div className={`notice ${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}><span>{notice.text}</span>{notice.tone === 'error' && <button className="secondary-button" onClick={() => setReloadOpen(true)}>Load latest saved book</button>}{saveState === 'error' && <button className="secondary-button" onClick={() => { void flushProject().then(() => setNotice('Book saved.')).catch(() => {}); }}>Try saving again</button>}<button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={15} /></button></div>}
      <div className="workspace-body">
        <main className="document-pane" id="document-pane">
          {view === 'manuscript' ? <>
            <div className="book-heading"><div className="eyebrow"><span className="tiny-rule" /> THE MANUSCRIPT <span className="draft-pill">FIRST DRAFT</span></div><div className="book-title-line"><h1>{project.title}</h1><button className="icon-button" title="Edit book title and subtitle" aria-label="Edit book details" onClick={() => setBookDetailsOpen(true)}><Settings2 size={16} /></button></div><p>{project.subtitle || 'A story waiting to be told.'}</p><div className="book-stats"><span><FileText size={14} />{project.scenes.length} {project.scenes.length === 1 ? 'chapter' : 'chapters'}</span><span>{words.toLocaleString()} words</span><span><Clock3 size={14} />{Math.max(1, Math.ceil(words / 220))} min read</span></div></div>
            <div className="manuscript-controls"><div className="view-switch" aria-label="Manuscript view"><button className={bookMode === 'continuous' ? 'selected' : ''} onClick={() => setBookMode('continuous')}><BookOpen size={14} />Continuous</button><button className={bookMode === 'chapter' ? 'selected' : ''} onClick={() => setBookMode('chapter')}><FileText size={14} />Chapter</button></div><button className="page-view-button" onClick={() => setPageViewOpen(true)}><BookOpen size={15} />Page view <span>· PDF</span></button></div>
            <div className="manuscript-pages">{(bookMode === 'continuous' ? project.scenes : [scene]).map(s => <ManuscriptEditor key={`${projectGeneration}-${s.id}`} scene={s} articles={project.articles} onChange={changeScene} onOpenArticle={openArticle} onFocusScene={setSelectedSceneId} focusQuote={focusEvidence?.sceneId === s.id ? focusEvidence.quote : undefined} focusToken={focusEvidence?.sceneId === s.id ? focusEvidence.key : undefined} />)}{bookMode === 'chapter' && project.scenes.length > 1 && <nav className="chapter-pager" aria-label="Chapter navigation">{sceneIndex > 0 ? <button className="secondary-button" onClick={() => jumpToScene(project.scenes[sceneIndex - 1].id)}><ArrowLeft size={15} /><span><small>Previous chapter</small>{project.scenes[sceneIndex - 1].title}</span></button> : <span />}{sceneIndex < project.scenes.length - 1 && <button className="secondary-button next" onClick={() => jumpToScene(project.scenes[sceneIndex + 1].id)}><span><small>Next chapter</small>{project.scenes[sceneIndex + 1].title}</span><ArrowRight size={15} /></button>}</nav>}<div className="manuscript-end"><span /> <Leaf size={18} /> <span /></div><p className="end-caption">Every story starts with a little ink.</p></div>
          </> : article ? <>
            <div className="article-page-heading">
              <div className="bible-heading-row"><div className="eyebrow"><Library size={15} /> YOUR STORY BIBLE</div><button className="secondary-button" onClick={manageTemplates}><Layers size={15} />Templates</button></div>
              <BibleBreadcrumbs article={article} articles={project.articles} onOpen={id => openArticle(id, true)} />
              <div className="article-title-line"><div><span className="kind-pill">{article.kind}</span><h1>{article.name}</h1></div>{!editArticle && <button className="secondary-button" onClick={() => setEditArticle(true)}><Pencil size={15} />Edit article</button>}</div>
              <p>{article.subtitle || 'A new thread in your world.'}</p>
              <div className="article-meta"><span>{article.status === 'draft' ? <Pencil size={13} /> : <Check size={13} />}{article.status === 'draft' ? 'Draft article' : 'Established canon'}</span><span>{mentions(article).length} chapter references</span>{subpages.length > 0 && <span>{subpages.length} subpages</span>}</div>
              {!editArticle && Boolean(article.tags?.length) && <div className="article-tags">{article.tags!.map(tag => <button key={tag} onClick={() => { setBibleQuery(`#${tag}`); if (window.matchMedia('(max-width: 720px)').matches) setSidebarOpen(true); }}>#{tag}</button>)}</div>}
              <div className="article-extra-actions">{!editArticle ? <>
                <button aria-pressed={Boolean(article.pinned)} onClick={() => pinArticle(article.id)}><Pin size={14} />{article.pinned ? 'Unpin page' : 'Pin page'}</button>
                <button onClick={() => setMovingArticleId(article.id)}><FolderInput size={14} />Move</button>
                <button onClick={() => startArticle(undefined, article.id)}><Plus size={14} />New subpage</button>
                <button onClick={saveAsTemplate}><Copy size={14} />Save as template</button>
                <button className="delete-action" onClick={() => setDeletingArticleId(article.id)}><Trash2 size={14} />Delete</button>
              </> : <span>{articleDirty ? 'Unsaved changes · save below when ready' : 'Editing article'}</span>}</div>
            </div>
            <div className="article-page-content">
              {editArticle ? <ArticleEditor key={article.id} article={article} articles={project.articles} onDirtyChange={setArticleDirty} onCancel={() => { setEditArticle(false); setArticleDirty(false); }} onSave={saved => { setProject(p => ({ ...p, articles: p.articles.map(a => a.id === saved.id ? saved : a) })); setEditArticle(false); setArticleDirty(false); }} /> : <><p id="bible-summary" className="article-lead">{article.summary || 'Every detail begins somewhere. Edit this article to give it a story.'}</p>{article.facts.length > 0 && <details key={article.id} id="bible-details" className="article-facts"><summary>Details &amp; fields <span>{article.facts.length}</span></summary><div className="fact-table">{article.facts.map((f, index) => <div key={index}><span>{f.label}</span><strong>{f.value || '—'}</strong></div>)}</div></details>}<div id="bible-prose" className="article-prose">{article.body.map((p, i) => <p key={i}>{p}</p>)}</div></>}
              <div id="bible-connections" className="article-section"><h3><Link2 size={16} /> Connected articles</h3>{article.relatedIds.length === 0 && <p className="muted">Connect this article to others from the article editor.</p>}<div className="related-grid">{article.relatedIds.map(id => project.articles.find(a => a.id === id)).filter((a): a is Article => Boolean(a)).map(a => <button key={a.id} onClick={() => openArticle(a.id, true)}><span className="related-initial">{a.name[0]}</span><span><strong>{a.name}</strong><small>{a.kind}</small></span><ChevronRight size={15} /></button>)}</div></div>
              {subpages.length > 0 && <div id="bible-subpages" className="article-section"><h3><BookMarked size={16} /> Subpages <span className="section-count">{subpages.length}</span></h3><div className="related-grid">{subpages.map(a => <button key={a.id} onClick={() => openArticle(a.id, true)}><FileText size={17} /><span><strong>{a.name}</strong><small>{a.kind}</small></span><ChevronRight size={15} /></button>)}</div></div>}
              {incomingLinks.length > 0 && <div className="article-section"><h3><Link2 size={16} /> Linked from</h3><div className="related-grid">{incomingLinks.map(a => <button key={a.id} onClick={() => openArticle(a.id, true)}><FileText size={17} /><span><strong>{a.name}</strong><small>{a.kind}</small></span><ChevronRight size={15} /></button>)}</div></div>}
              <div id="bible-mentions" className="article-section"><h3><BookOpen size={16} /> Appears in your manuscript</h3>{mentions(article).map(s => <button key={s.id} className="backlink" onClick={() => jumpToScene(s.id)}><span className="chapter-number">{String(s.chapter).padStart(2, '0')}</span><span>{s.title}</span><ChevronRight size={15} /></button>)}{mentions(article).length === 0 && <p className="muted">No manuscript mentions yet.</p>}</div>
            </div>
          </> : <div className="empty-bible"><Library size={34} /><h2>A world of your own.</h2><p>Add your first character, place, or idea to begin this book’s story bible.</p><button className="review-button" onClick={() => startArticle()}>New article</button><button className="secondary-button" onClick={manageTemplates}>Manage templates</button></div>}
        </main>

        <aside className="inspector">
          <div className="inspector-tabs" role="tablist" aria-label="Story companion"><button role="tab" aria-selected={inspector === 'context'} onClick={() => setInspector('context')}><BookMarked size={15} />Story context</button><button role="tab" aria-selected={inspector === 'review'} onClick={() => setInspector('review')}><Sparkles size={15} />Review{review && <span>{activeFindings.length}</span>}</button></div>
          <div className="inspector-scroll">
            {inspector === 'context' ? view === 'bible' && article ? <BibleContext article={article} articles={project.articles} editing={editArticle} onOpen={id => openArticle(id, true)} /> : <>
              <div className="inspector-intro"><div className="eyebrow">AT YOUR SIDE</div><h2>A world within reach.</h2><p>Follow a name in your manuscript to find the story behind it.</p></div>
              {article ? <div className="reference-card"><div className="reference-cover"><div className="reference-orbit" /><span className="reference-monogram">{article.name.split(' ').map(n => n[0]).slice(0, 2).join('')}</span><span className="reference-kind">{article.kind}</span></div><div className="reference-content"><div className="reference-heading"><h3>{article.name}</h3><span className="canon-check" title={article.status === 'draft' ? 'Draft article' : 'Established canon'}>{article.status === 'draft' ? <Pencil size={12} /> : <Check size={12} />}</span></div><p className="reference-subtitle">{article.subtitle}</p><p className="reference-summary">{article.summary}</p><dl>{article.facts.slice(0, 3).map((f, index) => <div key={index}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl><button className="open-article" onClick={() => openArticle(article.id, true)}>Open full article<ExternalLink size={14} /></button></div></div> : <div className="empty-bible"><BookMarked size={27} /><h2>Meet your world.</h2><p>Characters, places, and ideas for this book will appear here.</p><button className="secondary-button" onClick={() => startArticle()}>Add your first article</button></div>}
              <div className="context-section"><div className="section-label"><span>IN THIS CHAPTER</span><span>{sceneArticles.length}</span></div><div className="context-article-list">{sceneArticles.map(a => { const Icon = Object.hasOwn(kindIcon, a.kind) ? kindIcon[a.kind] : FileText; return <button className={a.id === article?.id ? 'selected' : ''} key={a.id} onClick={() => openArticle(a.id)}><span className="context-icon"><Icon size={16} /></span><span><strong>{a.name}</strong><small>{a.kind}</small></span><ChevronRight size={14} /></button>; })}</div></div>
              <div className="quiet-tip"><Link2 size={16} /><p>Your world is connected.<br /><span>Select text in the editor to link another article.</span></p></div>
            </> : <>
              <div className="inspector-intro"><div className="eyebrow">CONTINUITY DESK</div><h2>Keep the story true.</h2><p>Compare your manuscript with its established details.</p></div>
              <div className="demo-label"><Sparkles size={14} /><span>{aiReview && aiReady ? `Story bible checks + AI review · ${ai.status!.model}` : 'Story bible checks · on this computer'}</span></div>
              <p className="demo-explanation">Compares the manuscript with your established (canon) article facts: eye and hair color, lost objects, “cannot” rules, and characters who have died. Facts such as <em>Eyes: Green</em> or <em>Status: Dead (chapter 12)</em> give the checks more to work with.</p>
              <label className={`ai-review-toggle ${aiReady ? '' : 'unavailable'}`}><input type="checkbox" checked={aiReview && aiReady} disabled={!aiReady || checking} onChange={e => toggleAiReview(e.target.checked)} /><span><strong>Also run an AI review</strong><small>{aiReady ? 'Finds subtler contradictions. Sends the chapters in scope, some earlier chapters for context, and related canon articles to OpenAI. Long books go in several parts, each billed to your account.' : ai.loading ? 'Checking AI setup…' : 'Add an OpenAI API key to find subtler contradictions.'}</small>{!aiReady && !ai.loading && <button type="button" className="text-button" onClick={() => setAiSettingsOpen(true)}><KeyRound size={13} /> Add API key</button>}</span></label>
              <label className="scope-label">Review scope<select value={reviewScope} onChange={e => setReviewScope(e.target.value as 'book' | 'chapter')}><option value="book">Entire manuscript · {project.scenes.length} chapters</option><option value="chapter">Chapter {scene.chapter} · current chapter</option></select></label>
              {checking ? <div className="review-empty" role="status"><LoaderCircle className="spin" size={29} /><h3>Following the threads…</h3><p>{reviewProgress || 'Comparing your story bible with the manuscript.'}</p>{reviewProgress && <p className="review-wait">An AI review can take a minute or two per part.</p>}{reviewProgress && <button className="secondary-button" onClick={stopReview}>Cancel review</button>}</div> : !review ? <div className="review-empty"><div className="review-empty-icon"><CheckCheck size={28} strokeWidth={1.4} /></div><h3>A second pair of eyes.</h3><p>Run a check to see source-linked findings, then decide what belongs in your story.</p><button className="review-button" onClick={runReview}><Sparkles size={15} />Run check</button></div> : <>
                {stale && <div className="stale-notice" role="status"><AlertTriangle size={17} /><div><strong>Your draft has changed.</strong><p>Run the check again to refresh these findings.</p><button onClick={runReview}>Recheck manuscript</button></div></div>}
                {review.ai?.error && <div className="stale-notice" role="alert"><AlertTriangle size={17} /><div><strong>The AI review {review.ai.completed ? 'stopped early' : 'did not run'}.</strong><p>{review.ai.error} {review.ai.completed ? `Showing story bible checks and ${review.ai.completed} of ${review.ai.requests} AI parts.` : 'Showing the story bible checks only.'}</p><button onClick={() => setAiSettingsOpen(true)}>AI settings</button></div></div>}
                <div className="review-summary"><strong>{activeFindings.length} {activeFindings.length === 1 ? 'detail' : 'details'} to review</strong><span>{review.sceneIds.length} of {project.scenes.length} chapters checked</span>{review.sceneIds.length === 1 && <span>Reviewed: {project.scenes.find(s => s.id === review.sceneIds[0])?.title}</span>}</div>
                {displayedFindings.map(f => { const dismissed = review.dismissedIds.includes(f.id); return <article className={`finding ${f.severity} ${dismissed ? 'dismissed' : ''}`} key={f.id}><div className="finding-category">{f.severity === 'conflict' ? <AlertTriangle size={14} /> : <CircleHelp size={14} />}<span>{f.category}</span>{f.source === 'ai' && <span className="finding-source" title="Found by the AI review. Check the quoted passages.">AI</span>}<span className="finding-certainty">{f.severity === 'conflict' ? 'Conflict' : 'Question'}</span></div><h3>{f.title}</h3><p>{f.description}</p><div className="evidence-list">{f.evidence.map((e, i) => <button key={i} onClick={() => openEvidence(e)}><span><FileText size={12} />{e.label}<ExternalLink size={11} /></span><q>{e.quote}</q></button>)}</div><details><summary>Consider a revision</summary><p>{f.suggestion}</p></details><button className="intentional-button" onClick={() => setReview(r => r ? { ...r, dismissedIds: dismissed ? r.dismissedIds.filter(id => id !== f.id) : [...r.dismissedIds, f.id] } : r)}>{dismissed ? <RotateCcw size={13} /> : <Check size={13} />}{dismissed ? 'Restore finding' : 'Mark intentional'}</button></article>; })}
                {activeFindings.length === 0 && <div className="review-empty"><CheckCheck size={28} /><h3>No open findings.</h3><p>{review.findings.length ? 'All findings have been marked intentional.' : review.ai && !review.ai.error ? 'Neither the story bible checks nor the AI review found contradictions in this scope.' : 'The story bible checks found no contradictions in this scope.'} Automated checks can miss things.</p></div>}
                {review.dismissedIds.length > 0 && <button className="text-button" onClick={() => setShowIntentional(s => !s)}>{showIntentional ? 'Hide' : 'Show'} intentional findings ({review.dismissedIds.length})</button>}
                <p className="review-timestamp">Reviewed at {new Date(review.checkedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {stale ? 'Previous revision' : 'Current revision'}</p>
              </>}
            </>}
          </div>
          <div className="inspector-footer"><span className="small-spark">✧</span> A little structure. Room to imagine.</div>
        </aside>
      </div>
      <footer className="statusbar"><span><span className="status-dot" />{view === 'manuscript' ? `Chapter ${scene.chapter} of ${project.scenes.length} · ${sceneWords.toLocaleString()} ${sceneWords === 1 ? 'word' : 'words'}` : article ? `${article.kind} · ${article.name}` : 'Your story bible'}</span><span>{words.toLocaleString()} words{sessionWords !== 0 && <><span className="status-divider">|</span><span className={`session-words ${sessionWords > 0 ? 'up' : ''}`} title="Change in book length since you opened it">{sessionWords > 0 ? '+' : '−'}{Math.abs(sessionWords).toLocaleString()} this session</span></>}</span></footer>
    </div>

    {chapterDialog && <ChapterDialog key={chapterDialog} scene={project.scenes.find(s => s.id === chapterDialog)} total={project.scenes.length} onSave={saveChapter} onMove={offset => setProject(p => ({ ...p, scenes: moveChapter(p.scenes, chapterDialog, offset) }))} onDelete={() => removeChapter(chapterDialog)} onClose={() => setChapterDialog(null)} />}
    {aiSettingsOpen && <AiSettingsDialog onClose={() => setAiSettingsOpen(false)} />}
    {bookDetailsOpen && <BookDetailsDialog project={project} onSave={details => { setProject(p => ({ ...p, ...details })); setBookDetailsOpen(false); }} onClose={() => setBookDetailsOpen(false)} />}
    {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}
    {deletingArticle && <DeleteArticleDialog article={deletingArticle} impact={articleDeletionImpact(project, deletingArticle.id)} parentName={project.articles.find(a => a.id === deletingArticle.parentId)?.name} onBackup={() => downloadProject(project)} onDelete={() => removeArticle(deletingArticle.id)} onClose={() => setDeletingArticleId(null)} />}
    {deleteBookOpen && <DeleteBookDialog project={project} words={words} onBackup={() => downloadProject(project)} onDelete={deleteBook} onClose={() => setDeleteBookOpen(false)} />}
    {newBookOpen && <NewBookDialog onCreate={createBook} onClose={() => setNewBookOpen(false)} />}
    {newArticleOpen && <NewArticleDialog project={project} templates={templates} initialTemplate={creationTemplate} parentName={project.articles.find(a => a.id === creationParentId)?.name} onCreate={addArticle} onClose={() => setNewArticleOpen(false)} />}
    {movingArticle && <MoveArticleDialog article={movingArticle} articles={project.articles} onMove={parentId => relocateArticle(movingArticle.id, parentId)} onClose={() => setMovingArticleId(null)} />}
    {templatesOpen && <TemplateManager templates={templates} bookTitle={project.title} initialTemplate={templateSeed} onSave={saveTemplate} onDelete={deleteTemplate} onClose={() => setTemplatesOpen(false)} />}
    {pendingNavigation && <Modal title="Discard unsaved article changes?" onClose={() => setPendingNavigation(null)}><p className="modal-description">Your saved article will stay unchanged. Keep editing to save the changes first.</p><div className="modal-actions"><button className="secondary-button" onClick={() => setPendingNavigation(null)}>Keep editing</button><button className="danger-button" onClick={() => { setArticleDirty(false); const action = pendingNavigation; setPendingNavigation(null); action(); }}>Discard changes</button></div></Modal>}
    {searchOpen && <Modal title="Find in your story" onClose={closeSearch}><div className="search-input"><Search size={18} /><input aria-label="Search manuscript and story bible" placeholder="A name, a place, a passage…" autoFocus value={query} role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={searchResults.length ? `search-result-${activeSearchIndex}` : undefined}
      onChange={e => { setQuery(e.target.value); setSearchIndex(0); }}
      onKeyDown={e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!searchResults.length) return;
          const next = (activeSearchIndex + (e.key === 'ArrowDown' ? 1 : -1) + searchResults.length) % searchResults.length;
          setSearchIndex(next);
          document.getElementById(`search-result-${next}`)?.scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter' && searchResults[activeSearchIndex]) { e.preventDefault(); openSearchResult(searchResults[activeSearchIndex]); }
      }} /></div><div className="search-results" id="search-results" role="listbox" aria-label="Search results">{searchResults.map((r, index) => <button key={`${r.type}-${r.id}`} id={`search-result-${index}`} role="option" aria-selected={index === activeSearchIndex} className={index === activeSearchIndex ? 'active' : ''} onMouseMove={() => { if (index !== activeSearchIndex) setSearchIndex(index); }} onClick={() => openSearchResult(r)}>{r.type === 'scene' ? <FileText size={18} /> : <BookMarked size={18} />}<span><strong>{r.title}{r.type === 'scene' && r.matches > 0 && <span className="search-count">{r.matches} {r.matches === 1 ? 'match' : 'matches'}</span>}</strong><small>{r.subtitle}</small>{r.type === 'scene' && r.snippet && <span className="search-snippet">{r.snippet.before}<mark>{r.snippet.match}</mark>{r.snippet.after}</span>}</span><ChevronRight size={16} /></button>)}{searchResults.length === 0 && <p className="empty-search">No matches. Try a character name or a phrase from the book.</p>}</div><div className="modal-footnote">Searches your manuscript and all article text, fields, and tags. Use #tag to filter bible pages. ↑ ↓ to choose, Enter to open.</div></Modal>}
    <input ref={importInput} type="file" accept="application/json,.json" hidden onChange={e => void readBackup(e.target.files?.[0])} />
    {pageViewOpen && <Suspense fallback={<Modal title="Manuscript · Page view" onClose={() => setPageViewOpen(false)}><p className="modal-description">Loading page view…</p></Modal>}><ManuscriptPageView project={project} sceneId={scene.id} onClose={() => setPageViewOpen(false)} /></Suspense>}
    {exportOpen && <Modal title="Take your words with you" onClose={() => setExportOpen(false)}><p className="modal-description">Download a copy of the current project. Keep a backup somewhere separate from your book library.</p><div className="export-options"><button onClick={() => { setExportOpen(false); setPageViewOpen(true); }}><BookOpen size={23} /><span><strong>PDF manuscript</strong><small>Preview pages · formatted text, Letter or A4</small></span><Download size={17} /></button><button onClick={() => { setExportOpen(false); setReloadOpen(true); }}><BookMarked size={23} /><span><strong>Load latest saved book</strong><small>See changes saved by Storyforge or another tab</small></span></button><button onClick={() => { downloadManuscript(project); setExportOpen(false); }}><FileText size={23} /><span><strong>Manuscript</strong><small>Plain text · all chapters, without editor links</small></span><Download size={17} /></button><button onClick={() => { downloadProject(project); setExportOpen(false); }}><BookMarked size={23} /><span><strong>Project backup</strong><small>JSON · manuscript, articles, and connections</small></span><Download size={17} /></button><button onClick={() => { setImportMode('replace'); importInput.current?.click(); }}><Upload size={23} /><span><strong>Restore a backup</strong><small>Import a loreDNA JSON project</small></span><Upload size={17} /></button></div></Modal>}
    {pendingImport && <Modal title={importMode === 'add' ? 'Add this book to your library?' : 'Restore this project backup?'} onClose={() => setPendingImport(null)}><p className="modal-description">“{pendingImport.title}” contains {pendingImport.scenes.length} chapters and {pendingImport.articles.length} articles. {importMode === 'add' ? 'It will open as a separate book in your library.' : 'Restoring it replaces only the book currently open.'}</p><div className="modal-actions">{importMode === 'replace' && <button className="secondary-button" onClick={() => downloadProject(project)}>Back up current project</button>}<button className="review-button" disabled={changingBook} onClick={() => requestNavigation(() => { void restoreBackup(); })}>{importMode === 'add' ? 'Add book' : 'Restore project'}</button></div></Modal>}
    {reloadOpen && <Modal title="Load latest saved book?" onClose={() => setReloadOpen(false)}><p className="modal-description">This opens the current saved book, including Storyforge changes. Unsaved edits in this tab will be discarded. Export a backup first to keep them.</p><div className="modal-actions"><button className="secondary-button" onClick={() => downloadProject(project)}>Export backup</button><button className="review-button" onClick={() => requestNavigation(() => { void loadLatest(); })}>Load latest saved book</button></div></Modal>}
    {resetOpen && <Modal title="Restore the sample project?" onClose={() => setResetOpen(false)}><p className="modal-description">This replaces the current book’s manuscript and bible with the original fictional project. Your other books stay unchanged. Export a backup first if you want to keep your work.</p><div className="modal-actions"><button className="secondary-button" onClick={() => { downloadProject(project); }}>Export backup</button><button className="danger-button" onClick={() => requestNavigation(resetDemo)}>Restore sample</button></div></Modal>}
  </div>;
}
