import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileText, FolderTree, Layers, Link2, Pin, Search, X } from 'lucide-react';
import type { Article } from '../types';
import { articleMatches, articlePath, descendants, sortedArticles, visibleArticleIds } from '../lib/bibleOrganization';
import { Modal } from './Modal';

type Preferences = { mode: 'types' | 'tree'; expanded: string[]; collapsedKinds: string[] };
function readPreferences(bookId: string): Preferences {
  const fallback: Preferences = { mode: 'types', expanded: [], collapsedKinds: [] };
  try {
    const parsed = JSON.parse(localStorage.getItem(`loredna-bible-nav:${bookId}`) || 'null');
    if (!parsed || !['types', 'tree'].includes(parsed.mode)
      || !Array.isArray(parsed.expanded) || !parsed.expanded.every((id: unknown) => typeof id === 'string')
      || !Array.isArray(parsed.collapsedKinds) || !parsed.collapsedKinds.every((id: unknown) => typeof id === 'string')) return fallback;
    return parsed;
  } catch { return fallback; }
}

export function BibleNavigator({ articles, selectedId, bookId, query, onQuery, onOpen, onPin, onMove }: {
  articles: Article[]; selectedId?: string; bookId: string; query: string; onQuery: (query: string) => void;
  onOpen: (id: string) => void; onPin: (id: string) => void; onMove: (id: string, parentId: string | null) => void;
}) {
  const [preferences, setPreferences] = useState(() => readPreferences(bookId));
  const [status, setStatus] = useState('all');
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const filtered = Boolean(query.trim() || status !== 'all');
  const sorted = useMemo(() => sortedArticles(articles), [articles]);
  const matches = useMemo(() => sorted.filter(a => articleMatches(a, query, status)), [sorted, query, status]);
  const visible = useMemo(() => visibleArticleIds(articles, query, status), [articles, query, status]);
  const kinds = [...new Set(sorted.map(a => a.kind))].sort((a, b) => a.localeCompare(b));
  const children = useMemo(() => {
    const map = new Map<string | null, Article[]>();
    for (const article of sorted) map.set(article.parentId ?? null, [...(map.get(article.parentId ?? null) ?? []), article]);
    return map;
  }, [sorted]);
  const prohibited = useMemo(() => dragged ? new Set([dragged, ...descendants(articles, dragged)]) : new Set<string>(), [articles, dragged]);

  useEffect(() => {
    try { localStorage.setItem(`loredna-bible-nav:${bookId}`, JSON.stringify(preferences)); } catch { /* Navigation still works without remembered preferences. */ }
  }, [bookId, preferences]);
  useEffect(() => {
    if (!selectedId) return;
    const path = articlePath(articles, selectedId);
    setPreferences(p => {
      const expanded = [...new Set([...p.expanded, ...path.slice(0, -1).map(a => a.id)])];
      const collapsedKinds = p.collapsedKinds.filter(kind => kind !== path.at(-1)?.kind);
      if (expanded.length === p.expanded.length && collapsedKinds.length === p.collapsedKinds.length) return p;
      return { ...p, expanded, collapsedKinds };
    });
  }, [selectedId, articles]);

  function toggle(id: string, field: 'expanded' | 'collapsedKinds') {
    setPreferences(p => ({ ...p, [field]: p[field].includes(id) ? p[field].filter(value => value !== id) : [...p[field], id] }));
  }
  function row(article: Article, depth = 0, tree = false, shortcut = false) {
    const nested = tree ? (children.get(article.id) ?? []).filter(a => visible.has(a.id)) : [];
    const expanded = filtered || preferences.expanded.includes(article.id);
    const match = articleMatches(article, query, status);
    return <li key={article.id}>
      <div className={`bible-page-row ${selectedId === article.id ? 'selected' : ''} ${!match ? 'ancestor-match' : ''} ${over === article.id ? 'drop-target' : ''}`}
        style={{ paddingLeft: Math.min(depth, 8) * 13 + 2 }}
        draggable={!shortcut}
        onDragStart={event => { event.dataTransfer.setData('application/x-loredna-article', article.id); event.dataTransfer.effectAllowed = 'move'; setDragged(article.id); }}
        onDragEnd={() => { setDragged(null); setOver(null); }}
        onDragOver={event => { if (dragged && !prohibited.has(article.id)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setOver(article.id); } }}
        onDragLeave={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(null); }}
        onDrop={event => { event.preventDefault(); if (dragged && !prohibited.has(article.id)) { onMove(dragged, article.id); setPreferences(p => ({ ...p, mode: 'tree', expanded: [...new Set([...p.expanded, article.id])] })); } setDragged(null); setOver(null); }}>
        {nested.length > 0 ? <button className="tree-disclosure" aria-label={`${expanded ? 'Collapse' : 'Expand'} ${article.name}`} aria-expanded={expanded} onClick={() => toggle(article.id, 'expanded')}>{expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button> : <span className="tree-spacer" />}
        <button className="bible-page-link" aria-current={selectedId === article.id ? 'page' : undefined} onClick={() => onOpen(article.id)} title={articlePath(articles, article.id).map(a => a.name).join(' / ')}>
          <FileText size={14} /><span>{article.name}</span>{article.status === 'draft' && <span className="bible-draft-dot" aria-label="Draft" title="Draft" />}
        </button>
        <button className={`bible-pin ${article.pinned ? 'is-pinned' : ''}`} aria-label={`${article.pinned ? 'Unpin' : 'Pin'} ${article.name}`} aria-pressed={Boolean(article.pinned)} onClick={() => onPin(article.id)}><Pin size={12} /></button>
      </div>
      {nested.length > 0 && expanded && <ul>{nested.map(child => row(child, depth + 1, true))}</ul>}
    </li>;
  }
  return <nav className="bible-navigator" aria-label="Story bible pages">
    <div className="bible-nav-top">
    <div className="bible-filter"><Search size={14} /><input aria-label="Filter story bible" placeholder="Find a page or #tag" value={query} onChange={event => onQuery(event.target.value)} />{query && <button aria-label="Clear bible search" onClick={() => onQuery('')}><X size={13} /></button>}</div>
    <div className="bible-nav-controls">
      <div className="bible-mode" aria-label="Organize article navigation"><button aria-pressed={preferences.mode === 'types'} onClick={() => setPreferences(p => ({ ...p, mode: 'types' }))}><Layers size={13} />By type</button><button aria-pressed={preferences.mode === 'tree'} onClick={() => setPreferences(p => ({ ...p, mode: 'tree' }))}><FolderTree size={13} />Pages</button></div>
      <select aria-label="Filter by canon status" value={status} onChange={event => setStatus(event.target.value)}><option value="all">All</option><option value="draft">Draft</option><option value="canon">Canon</option></select>
    </div>
    </div>
    {articles.some(a => a.pinned) && !filtered && <section className="bible-pinned"><div className="bible-group-label"><Pin size={11} />PINNED</div><ul>{sorted.filter(a => a.pinned).map(a => row(a, 0, false, true))}</ul></section>}
    <div className={`bible-tree-heading ${dragged ? 'bible-root-drop' : ''} ${over === 'root' ? 'drop-target' : ''}`}
      onDragOver={event => { if (dragged) { event.preventDefault(); setOver('root'); } }} onDragLeave={() => setOver(null)}
      onDrop={event => { event.preventDefault(); if (dragged) onMove(dragged, null); setDragged(null); setOver(null); }}>
      <span>{dragged ? 'Drop here for top level' : filtered ? `${matches.length} matching ${matches.length === 1 ? 'page' : 'pages'}` : `${articles.length} pages`}</span>
      {!filtered && <button onClick={() => setPreferences(p => ({ ...p, expanded: [], collapsedKinds: kinds }))}>Collapse all</button>}
    </div>
    {preferences.mode === 'types' ? kinds.map(kind => {
      const pages = matches.filter(a => a.kind === kind);
      if (!pages.length) return null;
      const expanded = filtered || !preferences.collapsedKinds.includes(kind);
      return <section className="bible-kind-group" key={kind}><button className="bible-group-toggle" aria-expanded={expanded} onClick={() => toggle(kind, 'collapsedKinds')}>{expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}<span>{kind}</span><small>{pages.length}</small></button>{expanded && <ul>{pages.map(a => row(a))}</ul>}</section>;
    }) : <ul className="bible-page-tree">{(children.get(null) ?? []).filter(a => visible.has(a.id)).map(a => row(a, 0, true))}</ul>}
    {matches.length === 0 && <div className="bible-nav-empty"><p>{articles.length ? 'No pages match these filters.' : 'Your pages will appear here.'}</p>{filtered && <button onClick={() => { onQuery(''); setStatus('all'); }}>Clear filters</button>}</div>}
    {preferences.mode === 'tree' && articles.length > 1 && !filtered && <p className="bible-tree-hint">Drag a page onto another to nest it, or use Move on any article.</p>}
  </nav>;
}

export function MoveArticleDialog({ article, articles, onMove, onClose }: {
  article: Article; articles: Article[]; onMove: (parentId: string | null) => void; onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [parent, setParent] = useState(article.parentId ?? '');
  const excluded = new Set([article.id, ...descendants(articles, article.id)]);
  const candidates = sortedArticles(articles).filter(a => !excluded.has(a.id));
  return <Modal title={`Move “${article.name}”`} onClose={onClose} className="move-article-modal">
    <form onSubmit={event => { event.preventDefault(); onMove(parent || null); }}>
      <p className="modal-description">Choose where this page belongs. Its subpages move with it.</p>
      <div className="search-input"><Search size={16} /><input autoFocus aria-label="Find a parent page" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find a parent page…" /></div>
      <div className="move-destinations" role="radiogroup" aria-label="New parent page">
        <label><input type="radio" name="parent" value="" checked={!parent} onChange={() => setParent('')} /><FolderTree size={17} /><span>Top level<small>No parent page</small></span></label>
        {candidates.filter(a => a.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(a => <label key={a.id}><input type="radio" name="parent" value={a.id} checked={parent === a.id} onChange={() => setParent(a.id)} /><FileText size={17} /><span>{a.name}<small>{articlePath(articles, a.id).map(p => p.name).join(' / ')}</small></span></label>)}
        {candidates.length > 0 && !candidates.some(a => a.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())) && <p className="bible-nav-empty">No parent pages match.</p>}
      </div>
      <p className="move-selection">Destination: <strong>{parent ? articlePath(articles, parent).map(a => a.name).join(' / ') : 'Top level'}</strong></p>
      <div className="modal-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="review-button" type="submit">Move page</button></div>
    </form>
  </Modal>;
}

export function BibleBreadcrumbs({ article, articles, onOpen }: { article: Article; articles: Article[]; onOpen: (id: string) => void }) {
  const path = articlePath(articles, article.id);
  return <nav className="bible-breadcrumbs" aria-label="Article location"><span><FolderTree size={13} />Pages</span>{path.map((page, index) => <span key={page.id}><ChevronRight size={12} />{index === path.length - 1 ? <strong aria-current="page">{page.name}</strong> : <button onClick={() => onOpen(page.id)}>{page.name}</button>}</span>)}</nav>;
}

export function BibleContext({ article, articles, editing, onOpen }: { article: Article; articles: Article[]; editing: boolean; onOpen: (id: string) => void }) {
  const children = sortedArticles(articles.filter(a => a.parentId === article.id));
  const connections = sortedArticles(articles.filter(a => a.id !== article.id && (article.relatedIds.includes(a.id) || a.relatedIds.includes(article.id))));
  const parent = articles.find(a => a.id === article.parentId);
  const sections = [
    ['bible-summary', 'Summary'], ...(article.facts.length ? [['bible-details', 'Details & fields']] : []),
    ...(article.body.length ? [['bible-prose', 'Article text']] : []),
    ...(children.length ? [['bible-subpages', 'Subpages']] : []), ['bible-connections', 'Connections'], ['bible-mentions', 'Manuscript references'],
  ];
  function jump(id: string) {
    const target = document.getElementById(id);
    if (target instanceof HTMLDetailsElement) target.open = true;
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  return <div className="bible-context">
    <div className="inspector-intro"><div className="eyebrow">PAGE EXPLORER</div><h2>Around this page.</h2><p>Follow the structure and connections of your story bible.</p></div>
    {!editing && <nav className="bible-section-nav" aria-label="On this page"><div className="section-label"><span>ON THIS PAGE</span></div>{sections.map(([id, label]) => <button key={id} onClick={() => jump(id)}><span>{label}</span><ChevronRight size={13} /></button>)}</nav>}
    {parent && <section className="bible-context-section"><div className="section-label"><span>PARENT PAGE</span></div><button onClick={() => onOpen(parent.id)}><FolderTree size={15} /><span>{parent.name}</span><ChevronRight size={13} /></button></section>}
    {children.length > 0 && <section className="bible-context-section"><div className="section-label"><span>SUBPAGES</span><span>{children.length}</span></div>{children.map(a => <button key={a.id} onClick={() => onOpen(a.id)}><FileText size={14} /><span>{a.name}<small>{a.kind}</small></span><ChevronRight size={13} /></button>)}</section>}
    <section className="bible-context-section"><div className="section-label"><span>CONNECTED PAGES</span><span>{connections.length}</span></div>{connections.map(a => <button key={a.id} onClick={() => onOpen(a.id)}><Link2 size={14} /><span>{a.name}<small>{a.kind}</small></span><ChevronRight size={13} /></button>)}{connections.length === 0 && <p className="bible-nav-empty">Add connections from Edit article.</p>}</section>
  </div>;
}
