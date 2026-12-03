import { useCallback, useEffect, useId, useMemo, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react';
import { getMarkRange, isTextSelection, type Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { PluginKey, TextSelection, type SelectionBookmark, type Transaction } from '@tiptap/pm/state';
import { Bold, Check, ChevronDown, Italic, Link2, Link2Off, Search, Sparkles, X } from 'lucide-react';
import type { Article } from '../types';
import './ManuscriptSelectionMenu.css';

interface ManuscriptSelectionMenuProps {
  editor: Editor;
  articles: Article[];
  onTuneUp: () => void;
}

const appendToBody = () => document.body;

/** Keep the manuscript selection intact while the author searches the story bible. */
export function ManuscriptSelectionMenu({ editor, articles, onTuneUp }: ManuscriptSelectionMenuProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedText, setSelectedText] = useState('');
  const [scrollTarget, setScrollTarget] = useState<HTMLElement | Window>(window);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const linkButtonRef = useRef<HTMLButtonElement>(null);
  const savedSelection = useRef<SelectionBookmark | null>(null);
  const listId = useId();
  const pluginKey = useMemo(() => new PluginKey('manuscriptSelectionMenu'), [editor]);
  const formatting = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      linked: current.isActive('articleLink'),
      hasSelection: !current.state.selection.empty,
      articleId: current.getAttributes('articleLink').articleId as string | undefined,
    }),
  });

  const matches = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    return articles.filter(article => !term || [article.name, ...article.aliases]
      .some(name => name.toLocaleLowerCase().includes(term)));
  }, [articles, query]);
  const selectedIndex = Math.min(activeIndex, Math.max(matches.length - 1, 0));

  const closePicker = useCallback(() => {
    setPickerOpen(false);
    savedSelection.current = null;
  }, []);

  useEffect(() => {
    // EditorContent attaches Tiptap's initially detached DOM during mounting.
    setScrollTarget(editor.view.dom.closest<HTMLElement>('.document-pane') ?? window);
  }, [editor]);

  const options = useMemo(() => ({
    strategy: 'fixed' as const,
    placement: 'top' as const,
    offset: 10,
    flip: { padding: 12 },
    shift: { padding: 12 },
    hide: scrollTarget instanceof HTMLElement ? { boundary: scrollTarget } : true,
    scrollTarget,
    onHide: closePicker,
  }), [scrollTarget, closePicker]);

  const shouldShow = useCallback<NonNullable<ComponentProps<typeof BubbleMenu>['shouldShow']>>(
    ({ editor: current, view, state, element, from, to }) => {
      const focused = view.hasFocus() || element.contains(document.activeElement);
      const hasText = isTextSelection(state.selection) && !!state.doc.textBetween(from, to).trim();
      return current.isEditable && focused && (hasText || current.isActive('articleLink'));
    }, [],
  );

  useEffect(() => {
    const mapSelection = ({ transaction }: { transaction: Transaction }) => {
      if (savedSelection.current && transaction.docChanged) {
        savedSelection.current = savedSelection.current.map(transaction.mapping);
      }
    };
    editor.on('transaction', mapSelection);
    return () => {
      editor.off('transaction', mapSelection);
    };
  }, [editor]);

  useEffect(() => {
    const dismissOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target)) {
        closePicker();
        if (editor.view.dom.contains(target)) return;
        editor.view.dispatch(editor.state.tr.setMeta(pluginKey, 'hide'));
      }
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [editor, pluginKey, closePicker]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      editor.view.dispatch(editor.state.tr.setMeta(pluginKey, 'updatePosition'));
      if (pickerOpen) inputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [editor, pluginKey, pickerOpen, matches.length]);

  useEffect(() => {
    if (pickerOpen) {
      menuRef.current?.querySelector<HTMLElement>(`[data-result-index="${selectedIndex}"]`)
        ?.scrollIntoView({ block: 'nearest' });
    }
  }, [pickerOpen, selectedIndex]);

  function captureSelection() {
    const { selection, schema, doc } = editor.state;
    const range = selection.empty && schema.marks.articleLink
      ? getMarkRange(selection.$from, schema.marks.articleLink)
      : undefined;
    const linkSelection = range ? TextSelection.create(doc, range.from, range.to) : selection;
    savedSelection.current = linkSelection.getBookmark();
    setSelectedText(doc.textBetween(linkSelection.from, linkSelection.to, ' '));
  }

  function togglePicker() {
    if (pickerOpen) {
      closePicker();
      editor.commands.focus();
      return;
    }
    captureSelection();
    setQuery('');
    setActiveIndex(0);
    setPickerOpen(true);
  }

  function chooseArticle(article: Article) {
    const bookmark = savedSelection.current;
    if (!bookmark) return;
    editor.chain().focus().command(({ tr }) => {
      tr.setSelection(bookmark.resolve(tr.doc));
      return true;
    }).unsetMark('articleLinkSuppressed')
      .setMark('articleLink', { articleId: article.id, source: 'manual' }).run();
    closePicker();
  }

  function removeLink() {
    if (!savedSelection.current) captureSelection();
    const bookmark = savedSelection.current;
    if (!bookmark) return;
    editor.chain().focus().command(({ tr }) => {
      tr.setSelection(bookmark.resolve(tr.doc));
      return true;
    }).unsetMark('articleLink').setMark('articleLinkSuppressed').run();
    closePicker();
  }

  function escapeMenu(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (pickerOpen) {
      closePicker();
      linkButtonRef.current?.focus({ preventScroll: true });
    } else {
      editor.commands.focus();
      editor.view.dispatch(editor.state.tr.setMeta(pluginKey, 'hide'));
    }
  }

  return (
    <BubbleMenu editor={editor} pluginKey={pluginKey} ref={menuRef}
      appendTo={appendToBody} options={options} shouldShow={shouldShow}
      updateDelay={80} resizeDelay={16} className="manuscript-selection-menu">
      <div onKeyDown={escapeMenu} onBlur={event => {
        const next = event.relatedTarget as Node | null;
        if (next && !event.currentTarget.contains(next) && !editor.view.dom.contains(next)) {
          closePicker();
          editor.view.dispatch(editor.state.tr.setMeta(pluginKey, 'hide'));
        }
      }}>
      <div className="manuscript-selection-actions" role="group" aria-label="Format selected text">
        <button type="button" aria-label="Bold selected text" title="Bold"
          aria-pressed={formatting.bold} onMouseDown={event => event.preventDefault()}
          onClick={() => editor.chain().focus().toggleBold().run()}>
          <Bold size={17} />
        </button>
        <button type="button" aria-label="Italicize selected text" title="Italic"
          aria-pressed={formatting.italic} onMouseDown={event => event.preventDefault()}
          onClick={() => editor.chain().focus().toggleItalic().run()}>
          <Italic size={17} />
        </button>
        <span className="manuscript-selection-divider" aria-hidden="true" />
        <button type="button" ref={linkButtonRef} className="manuscript-selection-link"
          aria-label={formatting.linked ? 'Change article link' : 'Link to story bible article'}
          aria-expanded={pickerOpen} aria-controls={pickerOpen ? `${listId}-picker` : undefined}
          onMouseDown={event => event.preventDefault()} onClick={togglePicker}>
          <Link2 size={16} /><span>{formatting.linked ? 'Change link' : 'Link article'}</span>
          <ChevronDown size={13} className={pickerOpen ? 'is-open' : undefined} />
        </button>
        <button type="button" className="manuscript-selection-ai" disabled={!formatting.hasSelection}
          title={formatting.hasSelection ? 'Suggest an alternative phrasing' : 'Highlight a passage to tune it up'}
          onMouseDown={event => event.preventDefault()} onClick={() => {
            closePicker();
            editor.view.dispatch(editor.state.tr.setMeta(pluginKey, 'hide'));
            onTuneUp();
          }}><Sparkles size={15} /><span>AI editor tune up</span></button>
        {formatting.linked && <button type="button" aria-label="Remove article link"
          title="Remove link and keep this text unlinked on save"
          onMouseDown={event => event.preventDefault()} onClick={removeLink}>
          <Link2Off size={16} />
        </button>}
      </div>

      {pickerOpen && <div className="manuscript-link-picker" id={`${listId}-picker`}>
        <div className="manuscript-link-caption">
          <span>Link <q>{selectedText.length > 48 ? `${selectedText.slice(0, 48)}…` : selectedText}</q></span>
          <button type="button" aria-label="Close article picker" onClick={() => {
            closePicker();
            linkButtonRef.current?.focus({ preventScroll: true });
          }}><X size={15} /></button>
        </div>
        <div className="manuscript-link-search">
          <Search size={16} aria-hidden="true" />
          <input ref={inputRef} type="text" role="combobox" aria-label="Find an article by name or alias"
            aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
            aria-activedescendant={matches.length ? `${listId}-${selectedIndex}` : undefined}
            autoComplete="off" placeholder="Search names or aliases…" value={query}
            onChange={event => { setQuery(event.target.value); setActiveIndex(0); }}
            onKeyDown={event => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const delta = event.key === 'ArrowDown' ? 1 : -1;
                setActiveIndex(matches.length ? (selectedIndex + delta + matches.length) % matches.length : 0);
              } else if (event.key === 'Enter') {
                event.preventDefault();
                if (matches[selectedIndex]) chooseArticle(matches[selectedIndex]);
              }
            }} />
        </div>
        <div className="manuscript-link-results" id={listId} role="listbox" aria-label="Story bible articles">
          {matches.map((article, index) => {
            const matchingAlias = query.trim() && !article.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
              ? article.aliases.find(alias => alias.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
              : undefined;
            return <button type="button" role="option" tabIndex={-1} key={article.id}
              id={`${listId}-${index}`} data-result-index={index} aria-selected={index === selectedIndex}
              onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActiveIndex(index)}
              onClick={() => chooseArticle(article)}>
              <span className="manuscript-link-result-icon"><Link2 size={15} /></span>
              <span className="manuscript-link-result-text"><strong>{article.name}</strong>
                <small>{article.kind}{matchingAlias ? ` · Also called ${matchingAlias}` : ''}</small></span>
              {formatting.articleId === article.id && <Check size={15} aria-label="Currently linked" />}
            </button>;
          })}
          {!matches.length && <p className="manuscript-link-empty" role="status">
            {articles.length ? 'No matching articles. Try another name or alias.' : 'Create an article in your story bible to link it here.'}
          </p>}
        </div>
        <p className="manuscript-link-save-note">Names and aliases also link automatically on save.</p>
      </div>}
      </div>
    </BubbleMenu>
  );
}
