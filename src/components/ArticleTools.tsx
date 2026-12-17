import { Fragment, useEffect, useRef, useState } from 'react';
import { BookMarked, ChevronDown, Copy, FileText, Layers, Plus, Trash2, X } from 'lucide-react';
import { blankTemplate, createArticle, sameTemplateName, type TemplateScope } from '../lib/articles';
import { normalizeTags } from '../lib/bibleOrganization';
import type { Article, ArticleTemplate, Project } from '../types';
import { Modal } from './Modal';

type Fields = Article['facts'];
type ScopedTemplates = Record<TemplateScope, ArticleTemplate[]>;
const SCOPES: { scope: TemplateScope; label: string; help: string }[] = [
  { scope: 'book', label: 'This book only', help: 'For ideas that belong to this story, like a magic spell.' },
  { scope: 'user', label: 'All my books', help: 'For articles many stories need, like technologies.' },
];

function FieldEditor({ fields, onChange, defaults = false }: { fields: Fields; onChange: (fields: Fields) => void; defaults?: boolean }) {
  return <div className="field-editor">
    <div className="form-section-heading"><h3>{defaults ? 'Template fields' : 'Fields'}</h3><button type="button" className="secondary-button" onClick={() => onChange([...fields, { label: '', value: '' }])}><Plus size={14} />Add field</button></div>
    <p className="form-help">{defaults ? 'Give each field a label. Default values are optional.' : 'Record the details that matter for this article.'}</p>
    {fields.length === 0 && <div className="empty-fields">No fields yet. Add any detail—age, cost, allegiance, or something of your own.</div>}
    {fields.map((field, index) => <div className="field-row" key={index}>
      <label>Field label<input aria-label={`Field ${index + 1} label`} required value={field.label} placeholder="e.g. Cost" onChange={e => onChange(fields.map((f, i) => i === index ? { ...f, label: e.target.value } : f))} /></label>
      <label>{defaults ? 'Default value' : 'Value'}<input aria-label={`Field ${index + 1} value`} value={field.value} placeholder={defaults ? 'Leave blank for each article' : 'Add a detail'} onChange={e => onChange(fields.map((f, i) => i === index ? { ...f, value: e.target.value } : f))} /></label>
      <button type="button" className="icon-button remove-field" aria-label={`Remove field ${index + 1}`} onClick={() => onChange(fields.filter((_, i) => i !== index))}><X size={16} /></button>
    </div>)}
  </div>;
}

export function ArticleCreateMenu({ templates, onCreate, onManage }: {
  templates: ScopedTemplates; onCreate: (template?: ArticleTemplate) => void; onManage: () => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); toggle.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  return <div className="create-article-control" ref={root}>
    <div className="create-article-split"><button onClick={() => { setOpen(false); onCreate(); }}><Plus size={16} />New article</button><button ref={toggle} aria-label="Choose an article template" aria-expanded={open} onClick={() => setOpen(value => !value)}><ChevronDown size={16} /></button></div>
    {open && <div className="creation-options" aria-label="Article templates">{SCOPES.filter(({ scope }) => templates[scope].length).map(({ scope, label }) => <Fragment key={scope}><div className="creation-options-label">{label.toUpperCase()}</div>{templates[scope].map(template => <button key={template.id} onClick={() => { setOpen(false); onCreate(template); }}><BookMarked size={15} /><span>New {template.name.charAt(0).toLowerCase() + template.name.slice(1)}<small>{template.description || `${template.facts.length} custom fields`}</small></span></button>)}</Fragment>)}{!templates.book.length && !templates.user.length && <p>No templates yet. Make one for the way you write.</p>}<button className="manage-templates-option" onClick={() => { setOpen(false); onManage(); }}><Layers size={15} />Manage templates</button></div>}
  </div>;
}

export function NewArticleDialog({ project, templates, initialTemplate, parentName, onCreate, onClose }: {
  project: Project; templates: ScopedTemplates; initialTemplate?: ArticleTemplate; parentName?: string; onCreate: (article: Article) => void; onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState(initialTemplate?.id || '');
  const [error, setError] = useState('');
  const selected = [...templates.book, ...templates.user].find(t => t.id === templateId);
  return <Modal title="New article" onClose={onClose}>
    <form className="bible-form modal-form" onSubmit={e => {
      e.preventDefault();
      try { onCreate(createArticle(project, name, selected)); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Please give the article a name.'); }
    }}>
      <p className="form-intro">{parentName ? `A new subpage of ${parentName}.` : 'A small beginning for something in your world.'}</p>
      <label>Article name<input autoFocus required value={name} onChange={e => setName(e.target.value)} placeholder="What would you like to write about?" /></label>
      <label>Start with<select value={templateId} onChange={e => setTemplateId(e.target.value)}><option value="">Blank article</option>{SCOPES.filter(({ scope }) => templates[scope].length).map(({ scope, label }) => <optgroup label={label} key={scope}>{templates[scope].map(t => <option value={t.id} key={t.id}>{t.name}</option>)}</optgroup>)}</select></label>
      <div className="template-preview"><FileText size={20} /><div><strong>{selected ? `${selected.kind} · ${selected.facts.length} fields` : 'A blank page, ready for your ideas'}</strong><p>{selected?.description || 'Add your own text, fields, and article connections.'}</p>{selected && selected.facts.length > 0 && <div className="field-chips">{selected.facts.map((f, i) => <span key={i}>{f.label}</span>)}</div>}</div></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button className="review-button" type="submit"><Plus size={15} />Create article</button></div>
    </form>
  </Modal>;
}

export function ArticleEditor({ article, articles, onSave, onCancel, onDirtyChange }: {
  article: Article; articles: Article[]; onSave: (article: Article) => void; onCancel: () => void; onDirtyChange: (dirty: boolean) => void;
}) {
  const [draft, setDraft] = useState(() => structuredClone(article));
  const [aliases, setAliases] = useState(article.aliases.join('\n'));
  const [tags, setTags] = useState((article.tags ?? []).join(', '));
  const [body, setBody] = useState(article.body.join('\n\n'));
  const [error, setError] = useState('');
  const dirty = JSON.stringify(draft) !== JSON.stringify(article) || aliases !== article.aliases.join('\n') || body !== article.body.join('\n\n') || tags !== (article.tags ?? []).join(', ');
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const set = (patch: Partial<Article>) => setDraft(d => ({ ...d, ...patch }));
  return <form className="bible-form article-edit-form" onSubmit={e => {
    e.preventDefault();
    if (!draft.name.trim() || !draft.kind.trim()) { setError('Give the article both a name and a type.'); return; }
    if (draft.facts.some(f => !f.label.trim())) { setError('Give every field a label, or remove the empty field.'); return; }
    onSave({ ...draft, name: draft.name.trim(), kind: draft.kind.trim(), tags: normalizeTags(tags.split(',')), body: body.split(/\n\s*\n/).filter(p => p.trim()), aliases: [...new Set(aliases.split('\n').map(a => a.trim()).filter(Boolean))], facts: draft.facts.map(f => ({ label: f.label.trim(), value: f.value })) });
  }}>
    <div className="form-columns"><label>Article name<input autoFocus required value={draft.name} onChange={e => set({ name: e.target.value })} /></label><label>Article type<input required value={draft.kind} onChange={e => set({ kind: e.target.value })} placeholder="Character, location, spell…" /></label></div>
    <label>Subtitle<input value={draft.subtitle} onChange={e => set({ subtitle: e.target.value })} placeholder="A short description" /></label>
    <label>Tags <span className="label-hint">Separate with commas</span><input value={tags} onChange={e => setTags(e.target.value)} placeholder="Oberon, resistance, occupation" /><span className="form-help">Group pages across different types. Find them with #tag in the bible filter.</span></label>
    <div className="form-columns"><label>Aliases <span className="label-hint">One per line</span><textarea rows={3} value={aliases} onChange={e => setAliases(e.target.value)} placeholder="Other names used in the manuscript" /></label><label>Canon status<select value={draft.status || 'canon'} onChange={e => set({ status: e.target.value as 'draft' | 'canon' })}><option value="draft">Draft · still developing</option><option value="canon">Established canon</option></select><span className="form-help">Keep ideas in draft until you decide they belong.</span></label></div>
    <label>Summary<textarea value={draft.summary} onChange={e => set({ summary: e.target.value })} rows={3} placeholder="The essentials, at a glance" /></label>
    <label>Article text<textarea value={body} onChange={e => setBody(e.target.value)} rows={8} placeholder="History, details, open questions…" /></label>
    <FieldEditor fields={draft.facts} onChange={facts => set({ facts })} />
    <fieldset className="related-picker"><legend>Connected articles</legend><p className="form-help">Link this entry to the people, places, and ideas around it.</p><div>{articles.filter(a => a.id !== article.id).map(a => <label key={a.id}><input type="checkbox" checked={draft.relatedIds.includes(a.id)} onChange={e => set({ relatedIds: e.target.checked ? [...draft.relatedIds, a.id] : draft.relatedIds.filter(id => id !== a.id) })} /><span>{a.name}<small>{a.kind}</small></span></label>)}</div></fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="form-actions"><button className="secondary-button" type="button" onClick={onCancel}>Cancel editing</button><button type="submit" className="review-button">Save article</button></div>
  </form>;
}

interface TemplateEdit {
  template: ArticleTemplate; scope: TemplateScope;
  /** Where an existing template is stored now; absent for a new one. */
  saved?: { id: string; scope: TemplateScope };
  /** A moved template gets its own ID, because other books can hold a template with the old one. */
  movedId: string;
}

export function TemplateManager({ templates, bookTitle, initialTemplate, onSave, onDelete, onClose }: {
  templates: ScopedTemplates; bookTitle: string; initialTemplate?: ArticleTemplate;
  onSave: (template: ArticleTemplate, scope: TemplateScope, movedFrom?: { id: string; scope: TemplateScope }) => Promise<void>;
  onDelete: (id: string, scope: TemplateScope) => Promise<void>; onClose: () => void;
}) {
  const beginEdit = (template: ArticleTemplate, scope: TemplateScope, existing: boolean): TemplateEdit =>
    ({ template: structuredClone(template), scope, saved: existing ? { id: template.id, scope } : undefined, movedId: crypto.randomUUID() });
  const [editing, setEditing] = useState<TemplateEdit | null>(() => initialTemplate ? beginEdit(initialTemplate, 'book', false) : null);
  const [original, setOriginal] = useState(() => JSON.stringify(editing));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [discard, setDiscard] = useState<'list' | 'close' | null>(null);
  const dirty = editing && JSON.stringify(editing) !== original;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const startEditing = (template: ArticleTemplate, scope: TemplateScope, existing: boolean) => {
    const next = beginEdit(template, scope, existing);
    setEditing(next); setOriginal(JSON.stringify(next)); setError(''); setPendingDelete(null);
  };
  const leave = (destination: 'list' | 'close') => {
    if (busy) return;
    if (dirty) { setDiscard(destination); return; }
    setError('');
    if (destination === 'close') onClose(); else setEditing(null);
  };
  const run = async (work: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await work(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'The template could not be saved. Please try again.'); }
    finally { setBusy(false); }
  };
  const set = (patch: Partial<ArticleTemplate>) => setEditing(d => d ? { ...d, template: { ...d.template, ...patch } } : d);
  const save = ({ template, scope, saved, movedId }: TemplateEdit) => {
    if (!template.name.trim() || !template.kind.trim()) { setError('Give the template a name and an article type.'); return; }
    if (template.facts.some(f => !f.label.trim())) { setError('Give every template field a label, or remove it.'); return; }
    if ([...templates.book, ...templates.user].some(t => t.id !== template.id && t.id !== movedId && sameTemplateName(t.name, template.name))) { setError('A template with that name already exists. Choose another name.'); return; }
    const moved = saved && saved.scope !== scope;
    const next = { ...template, id: moved ? movedId : template.id, name: template.name.trim(), kind: template.kind.trim(), facts: template.facts.map(f => ({ label: f.label.trim(), value: f.value })) };
    void run(async () => { await onSave(next, scope, moved ? saved : undefined); setEditing(null); });
  };
  const draft = editing?.template;
  return <Modal title={editing ? 'Edit template' : 'Article templates'} className="template-modal" onClose={() => leave('close')}>
    {discard ? <div className="discard-panel"><h3>Discard unsaved template changes?</h3><p>Your saved template and existing articles will stay as they are.</p><div className="form-actions"><button className="secondary-button" onClick={() => setDiscard(null)}>Keep editing</button><button className="danger-button" onClick={() => { const destination = discard; setDiscard(null); setError(''); if (destination === 'close') onClose(); else setEditing(null); }}>Discard changes</button></div></div> : editing && draft ? <form className="bible-form modal-form" onSubmit={e => { e.preventDefault(); if (!busy) save(editing); }}>
      <p className="form-intro">Design a starting point you can use again. Articles get their own copy, so later template changes leave them intact.</p>
      <div className="form-columns"><label>Template name<input autoFocus required value={draft.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Spell" /></label><label>Article type<input required value={draft.kind} onChange={e => set({ kind: e.target.value })} placeholder="e.g. Spell" /></label></div>
      <fieldset className="template-scope"><legend>Available in</legend><div>{SCOPES.map(({ scope, label, help }) => <label key={scope}><input type="radio" name="template-scope" checked={editing.scope === scope} onChange={() => setEditing({ ...editing, scope })} /><span>{label}<small>{help}</small></span></label>)}</div>
        {editing.saved?.scope === 'user' && editing.scope === 'book' && <p className="form-help" role="status">Saving moves this template into “{bookTitle}”. Your other books will no longer offer it; their existing articles stay unchanged.</p>}
      </fieldset>
      <label>Description<input value={draft.description} onChange={e => set({ description: e.target.value })} placeholder="What is this template for?" /></label>
      <div className="template-menu-preview">Creation shortcut <strong>New {draft.name.trim().toLowerCase() || '…'}</strong></div>
      <FieldEditor fields={draft.facts} onChange={facts => set({ facts })} defaults />
      <details className="starter-content" open={Boolean(initialTemplate)}><summary>Starter content <span>Optional</span></summary><div><label>Default subtitle<input value={draft.subtitle} onChange={e => set({ subtitle: e.target.value })} /></label><label>Default summary<textarea rows={3} value={draft.summary} onChange={e => set({ summary: e.target.value })} /></label><label>Default article text<textarea rows={6} value={draft.body.join('\n\n')} onChange={e => set({ body: e.target.value.split('\n\n') })} placeholder="Add writing prompts or a starting outline" /></label></div></details>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => leave('list')}>Back to templates</button><button type="submit" className="review-button" disabled={busy}>{busy ? 'Saving…' : 'Save template'}</button></div>
    </form> : <div className="template-library">
      <div className="template-library-intro"><div><p className="eyebrow">MAKE ROOM FOR YOUR WORLD</p><p>Characters, locations, spells, relationships. Decide what an article can be.</p></div><button className="review-button" onClick={() => startEditing(blankTemplate(), 'book', false)}><Plus size={15} />New template</button></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {SCOPES.map(({ scope, label, help }) => <section className="template-group" key={scope}><h3>{label}</h3>
        {templates[scope].length === 0 && <p className="template-group-empty">{help}</p>}
        <div className="template-list">{templates[scope].map(template => <article className="template-card" key={template.id}><div className="template-card-icon"><BookMarked size={22} /></div><div className="template-card-content"><h3>{template.name}</h3><p>{template.description || `A starting point for a ${template.kind.toLowerCase()} article.`}</p><div className="field-chips">{template.facts.slice(0, 5).map((f, i) => <span key={i}>{f.label}</span>)}{template.facts.length > 5 && <span>+{template.facts.length - 5}</span>}</div><div className="template-card-actions"><button className="secondary-button" disabled={busy} aria-label={`Edit ${template.name} template`} onClick={() => startEditing(template, scope, true)}>Edit</button><button className="icon-button" disabled={busy} title="Duplicate template" aria-label={`Duplicate ${template.name} template`} onClick={() => startEditing({ ...template, id: crypto.randomUUID(), name: `${template.name} copy` }, scope, false)}><Copy size={15} /></button><button className="icon-button" disabled={busy} title="Delete template" aria-label={`Delete ${template.name} template`} onClick={() => setPendingDelete(template.id)}><Trash2 size={15} /></button></div>{pendingDelete === template.id && <div className="template-delete-confirm"><p>{scope === 'user' ? 'Delete this template from all your books?' : 'Delete this template?'} Existing articles stay unchanged.</p><div><button className="secondary-button" disabled={busy} onClick={() => setPendingDelete(null)}>Keep template</button><button className="danger-button" disabled={busy} onClick={() => void run(async () => { await onDelete(template.id, scope); setPendingDelete(null); })}>Delete template</button></div></div>}</div></article>)}</div>
      </section>)}
      <div className="template-library-note"><FileText size={16} /><span><strong>New article</strong> always opens a blank page. This book’s templates are included in its backup; templates for all your books are not.</span></div>
    </div>}
  </Modal>;
}
