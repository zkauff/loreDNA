import { useEffect, useRef, useState } from 'react';
import { BookMarked, ChevronDown, Copy, FileText, Layers, Plus, Trash2, X } from 'lucide-react';
import { blankTemplate, createArticle } from '../lib/articles';
import { normalizeTags } from '../lib/bibleOrganization';
import type { Article, ArticleTemplate } from '../types';
import { Modal } from './Modal';

type Fields = Article['facts'];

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
  templates: ArticleTemplate[]; onCreate: (template?: ArticleTemplate) => void; onManage: () => void;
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
    {open && <div className="creation-options" aria-label="Article templates"><div className="creation-options-label">START FROM A TEMPLATE</div>{templates.map(template => <button key={template.id} onClick={() => { setOpen(false); onCreate(template); }}><BookMarked size={15} /><span>New {template.name.charAt(0).toLowerCase() + template.name.slice(1)}<small>{template.description || `${template.facts.length} custom fields`}</small></span></button>)}{templates.length === 0 && <p>No templates yet. Make one for the way you write.</p>}<button className="manage-templates-option" onClick={() => { setOpen(false); onManage(); }}><Layers size={15} />Manage templates</button></div>}
  </div>;
}

export function NewArticleDialog({ templates, initialTemplate, parentName, onCreate, onClose }: {
  templates: ArticleTemplate[]; initialTemplate?: ArticleTemplate; parentName?: string; onCreate: (article: Article) => void; onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState(initialTemplate?.id || '');
  const [error, setError] = useState('');
  const selected = templates.find(t => t.id === templateId);
  return <Modal title="New article" onClose={onClose}>
    <form className="bible-form modal-form" onSubmit={e => {
      e.preventDefault();
      try { onCreate(createArticle(name, selected)); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Please give the article a name.'); }
    }}>
      <p className="form-intro">{parentName ? `A new subpage of ${parentName}.` : 'A small beginning for something in your world.'}</p>
      <label>Article name<input autoFocus required value={name} onChange={e => setName(e.target.value)} placeholder="What would you like to write about?" /></label>
      <label>Start with<select value={templateId} onChange={e => setTemplateId(e.target.value)}><option value="">Blank article</option>{templates.map(t => <option value={t.id} key={t.id}>{t.name}</option>)}</select></label>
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

export function TemplateManager({ templates, initialTemplate, onChange, onClose }: {
  templates: ArticleTemplate[]; initialTemplate?: ArticleTemplate; onChange: (templates: ArticleTemplate[]) => void; onClose: () => void;
}) {
  const [editing, setEditing] = useState<ArticleTemplate | null>(() => initialTemplate ? structuredClone(initialTemplate) : null);
  const [original, setOriginal] = useState(() => initialTemplate ? JSON.stringify(initialTemplate) : '');
  const [error, setError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [discard, setDiscard] = useState<'list' | 'close' | null>(null);
  const dirty = editing && JSON.stringify(editing) !== original;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const startEditing = (template: ArticleTemplate) => { setEditing(structuredClone(template)); setOriginal(JSON.stringify(template)); setError(''); };
  const leave = (destination: 'list' | 'close') => {
    if (dirty) { setDiscard(destination); return; }
    if (destination === 'close') onClose(); else setEditing(null);
  };
  const set = (patch: Partial<ArticleTemplate>) => setEditing(d => d ? { ...d, ...patch } : d);
  return <Modal title={editing ? 'Edit template' : 'Article templates'} className="template-modal" onClose={() => leave('close')}>
    {discard ? <div className="discard-panel"><h3>Discard unsaved template changes?</h3><p>Your saved template and existing articles will stay as they are.</p><div className="form-actions"><button className="secondary-button" onClick={() => setDiscard(null)}>Keep editing</button><button className="danger-button" onClick={() => { const destination = discard; setDiscard(null); if (destination === 'close') onClose(); else setEditing(null); }}>Discard changes</button></div></div> : editing ? <form className="bible-form modal-form" onSubmit={e => {
      e.preventDefault();
      if (!editing.name.trim() || !editing.kind.trim()) { setError('Give the template a name and an article type.'); return; }
      if (editing.facts.some(f => !f.label.trim())) { setError('Give every template field a label, or remove it.'); return; }
      if (templates.some(t => t.id !== editing.id && t.name.toLowerCase() === editing.name.trim().toLowerCase())) { setError('A template with that name already exists. Choose another name.'); return; }
      const saved = { ...editing, name: editing.name.trim(), kind: editing.kind.trim(), facts: editing.facts.map(f => ({ label: f.label.trim(), value: f.value })) };
      onChange(templates.some(t => t.id === saved.id) ? templates.map(t => t.id === saved.id ? saved : t) : [...templates, saved]);
      setEditing(null); setError('');
    }}>
      <p className="form-intro">Design a starting point you can use again. Articles get their own copy, so later template changes leave them intact.</p>
      <div className="form-columns"><label>Template name<input autoFocus required value={editing.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Spell" /></label><label>Article type<input required value={editing.kind} onChange={e => set({ kind: e.target.value })} placeholder="e.g. Spell" /></label></div>
      <label>Description<input value={editing.description} onChange={e => set({ description: e.target.value })} placeholder="What is this template for?" /></label>
      <div className="template-menu-preview">Creation shortcut <strong>New {editing.name.trim().toLowerCase() || '…'}</strong></div>
      <FieldEditor fields={editing.facts} onChange={facts => set({ facts })} defaults />
      <details className="starter-content" open={Boolean(initialTemplate)}><summary>Starter content <span>Optional</span></summary><div><label>Default subtitle<input value={editing.subtitle} onChange={e => set({ subtitle: e.target.value })} /></label><label>Default summary<textarea rows={3} value={editing.summary} onChange={e => set({ summary: e.target.value })} /></label><label>Default article text<textarea rows={6} value={editing.body.join('\n\n')} onChange={e => set({ body: e.target.value.split('\n\n') })} placeholder="Add writing prompts or a starting outline" /></label></div></details>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions"><button type="button" className="secondary-button" onClick={() => leave('list')}>Back to templates</button><button type="submit" className="review-button">Save template</button></div>
    </form> : <div className="template-library">
      <div className="template-library-intro"><div><p className="eyebrow">MAKE ROOM FOR YOUR WORLD</p><p>Characters, locations, spells, relationships. Decide what an article can be.</p></div><button className="review-button" onClick={() => startEditing(blankTemplate())}><Plus size={15} />New template</button></div>
      <div className="template-list">{templates.map(template => <article className="template-card" key={template.id}><div className="template-card-icon"><BookMarked size={22} /></div><div className="template-card-content"><h3>{template.name}</h3><p>{template.description || `A starting point for a ${template.kind.toLowerCase()} article.`}</p><div className="field-chips">{template.facts.slice(0, 5).map((f, i) => <span key={i}>{f.label}</span>)}{template.facts.length > 5 && <span>+{template.facts.length - 5}</span>}</div><div className="template-card-actions"><button className="secondary-button" aria-label={`Edit ${template.name} template`} onClick={() => startEditing(template)}>Edit</button><button className="icon-button" title="Duplicate template" aria-label={`Duplicate ${template.name} template`} onClick={() => startEditing({ ...structuredClone(template), id: crypto.randomUUID(), name: `${template.name} copy` })}><Copy size={15} /></button><button className="icon-button" title="Delete template" aria-label={`Delete ${template.name} template`} onClick={() => setPendingDelete(template.id)}><Trash2 size={15} /></button></div>{pendingDelete === template.id && <div className="template-delete-confirm"><p>Delete this template? Existing articles stay unchanged.</p><div><button className="secondary-button" onClick={() => setPendingDelete(null)}>Keep template</button><button className="danger-button" onClick={() => { onChange(templates.filter(t => t.id !== template.id)); setPendingDelete(null); }}>Delete template</button></div></div>}</div></article>)}</div>
      {templates.length === 0 && <div className="template-empty"><Layers size={30} /><h3>Your templates start here.</h3><p>Create your first template, or keep writing with a blank article.</p></div>}
      <div className="template-library-note"><FileText size={16} /><span><strong>New article</strong> always opens a blank page. Templates are optional and travel with your project backup.</span></div>
    </div>}
  </Modal>;
}
