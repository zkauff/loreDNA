import { Fragment, useEffect, useRef, useState } from 'react';
import { Extension } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { ManuscriptToolbar } from './ManuscriptToolbar';
import { manuscriptExtensions, parseManuscript, reconcileArticleLinks } from '../lib/articleLinks';
import { ManuscriptSelectionMenu } from './ManuscriptSelectionMenu';
import { AiTuneUpDialog } from './AiTuneUpDialog';
import { capturePassage, type SelectedPassage } from '../lib/tuneUp';
import type { Article, Scene } from '../types';

const evidenceHighlightKey = new PluginKey<DecorationSet>('evidenceHighlight');
const normalizeWhitespace = (value: string) => value.replace(/\s+/g, ' ').trim();

// Decorations belong to the editor view, so review highlighting never enters saved prose.
const EvidenceHighlight = Extension.create({
  name: 'evidenceHighlight',
  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      key: evidenceHighlightKey,
      state: {
        init: () => DecorationSet.empty,
        apply(transaction, decorations) {
          const quote = transaction.getMeta(evidenceHighlightKey) as string | undefined;
          if (quote === undefined) return decorations.map(transaction.mapping, transaction.doc);
          const normalizedQuote = normalizeWhitespace(quote);
          if (!normalizedQuote) return DecorationSet.empty;
          let match: Decoration | undefined;
          transaction.doc.descendants((node, position) => {
            if (match) return false;
            if (node.isTextblock && normalizeWhitespace(node.textContent).includes(normalizedQuote)) {
              match = Decoration.node(position, position + node.nodeSize, { class: 'evidence-highlight' });
              return false;
            }
            return true;
          });
          return DecorationSet.create(transaction.doc, match ? [match] : []);
        },
      },
      props: {
        decorations: state => evidenceHighlightKey.getState(state),
      },
    })];
  },
});

export interface ManuscriptEditorProps {
  scene: Scene;
  articles: Article[];
  onChange: (sceneId: string, html: string) => void;
  onOpenArticle: (articleId: string) => void;
  onFocusScene?: (sceneId: string) => void;
  focusQuote?: string;
  focusToken?: number | string;
}

function getArticleAnchor(target: EventTarget | null): HTMLAnchorElement | null {
  return target instanceof Element
    ? target.closest<HTMLAnchorElement>('a[data-article-id]')
    : null;
}

function chapterNumber(chapter: number): string {
  const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  return numerals[chapter - 1] ?? String(chapter);
}

export function ManuscriptEditor({
  scene,
  articles,
  onChange,
  onOpenArticle,
  onFocusScene,
  focusQuote,
  focusToken,
}: ManuscriptEditorProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [tuneUpPassage, setTuneUpPassage] = useState<SelectedPassage | null>(null);
  // Refs keep editor callbacks current without reconstructing the editor on each save.
  const latest = useRef({ scene, articles, onChange, onOpenArticle, onFocusScene });
  latest.current = { scene, articles, onChange, onOpenArticle, onFocusScene };

  const editor = useEditor({
    extensions: [
      ...manuscriptExtensions(id => latest.current.articles.find(article => article.id === id)),
      EvidenceHighlight,
    ],
    content: scene.html,
    parseOptions: { preserveWhitespace: 'full' },
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: 'manuscript-editor',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': `${scene.title} manuscript`,
        spellcheck: 'true',
      },
      handleDOMEvents: {
        click: (view, event) => {
          const anchor = getArticleAnchor(event.target);
          const articleId = anchor?.dataset.articleId;
          if (!articleId) return false;
          event.preventDefault();
          if (view.state.selection.empty) latest.current.onOpenArticle(articleId);
          return true;
        },
        keydown: (_view, event) => {
          if (event.key !== 'Enter') return false;
          const anchor = getArticleAnchor(event.target);
          const articleId = anchor?.dataset.articleId;
          if (!articleId) return false;
          event.preventDefault();
          latest.current.onOpenArticle(articleId);
          return true;
        },
      },
    },
    onUpdate: ({ editor: updatedEditor }) => {
      latest.current.onChange(latest.current.scene.id, updatedEditor.getHTML());
    },
    onFocus: () => {
      latest.current.onFocusScene?.(latest.current.scene.id);
    },
  }, [scene.id]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const external = parseManuscript(scene.html, editor.schema);
    if (external.eq(editor.state.doc)) return;
    const links = reconcileArticleLinks(editor.state.tr, articles);
    if (links.doc.eq(external)) {
      // Saving only changed reference marks: keep the cursor, selection, and undo history.
      editor.view.dispatch(links.setMeta('addToHistory', false).setMeta('preventUpdate', true));
    } else {
      // A reset/import may replace actual prose.
      editor.commands.setContent(scene.html, { emitUpdate: false, parseOptions: { preserveWhitespace: 'full' } });
    }
  }, [editor, scene.html, articles]);

  useEffect(() => {
    if (!editor) return;
    editor.view.dispatch(editor.state.tr.setMeta(evidenceHighlightKey, focusQuote ?? ''));
    if (!focusQuote) return;
    const frame = requestAnimationFrame(() => {
      const passage = sectionRef.current?.querySelector<HTMLElement>('.evidence-highlight');
      const target = passage ?? sectionRef.current;
      target?.scrollIntoView({ behavior: 'smooth', block: passage ? 'center' : 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [editor, focusQuote, focusToken, scene.id]);

  return (
    <section
      className="scene-section"
      id={`scene-${scene.id}`}
      ref={sectionRef}
      aria-labelledby={`scene-title-${scene.id}`}
    >
      <header className="scene-heading">
        <div className="scene-kicker">
          <span className="scene-chapter-number">Chapter {chapterNumber(scene.chapter)}</span>
          {scene.subtitle && <span>{scene.subtitle}</span>}
        </div>
        <h2 id={`scene-title-${scene.id}`}>{scene.title}</h2>
        <div className="scene-meta">
          {([['Point of view', scene.pov], ['Location', scene.location], ['Story time', scene.storyTime]] as const)
            .filter(([, value]) => value)
            .map(([label, value], index) => <Fragment key={label}>
              {index > 0 && <span aria-hidden="true">·</span>}
              <span title={label}>{value}</span>
            </Fragment>)}
        </div>
      </header>

      {editor && <ManuscriptToolbar editor={editor} title={scene.title} />}

      <EditorContent editor={editor} />
      {editor && <ManuscriptSelectionMenu editor={editor} articles={articles}
        onTuneUp={() => setTuneUpPassage(capturePassage(editor.state))} />}
      {editor && tuneUpPassage && <AiTuneUpDialog editor={editor} passage={tuneUpPassage} articles={articles}
        onClose={() => setTuneUpPassage(null)} />}
    </section>
  );
}

export default ManuscriptEditor;
