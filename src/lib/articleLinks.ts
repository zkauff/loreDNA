import { Mark, getSchema, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { DOMParser as ProseMirrorDOMParser, DOMSerializer } from '@tiptap/pm/model';
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import type { Transaction } from '@tiptap/pm/state';
import type { Article, Project } from '../types';
import { findArticleMatches } from './articleMatching';
import { ManuscriptTextStyle, ManuscriptParagraphStyle, ManuscriptPageBreak } from './manuscriptFormatting';

interface ArticleLinkOptions { getArticle: (id: string) => Article | undefined }

/** Legacy links are manual; automatic links can be recomputed without overriding the author. */
export const ArticleLink = Mark.create<ArticleLinkOptions>({
  name: 'articleLink',
  inclusive: false,
  addOptions() { return { getArticle: () => undefined }; },
  addAttributes() {
    return {
      articleId: {
        default: null,
        parseHTML: element => element.getAttribute('data-article-id'),
        renderHTML: attributes => ({ 'data-article-id': attributes.articleId }),
      },
      source: {
        default: 'manual',
        parseHTML: element => element.getAttribute('data-link-source') === 'auto' ? 'auto' : 'manual',
        renderHTML: attributes => ({ 'data-link-source': attributes.source }),
      },
    };
  },
  parseHTML() { return [{ tag: 'a[data-article-id]' }]; },
  renderHTML({ HTMLAttributes }) {
    const id = String(HTMLAttributes['data-article-id'] ?? '');
    const article = this.options.getArticle(id);
    return ['a', mergeAttributes(HTMLAttributes, {
      href: `#article-${encodeURIComponent(id)}`, class: 'article-mention', tabindex: '0',
      title: article ? `${article.name} — ${article.summary}` : 'Open bible article',
      'aria-label': article ? `Open ${article.name} in the story bible` : 'Open bible article',
    }), 0];
  },
});

/** An explicit unlink is a durable author choice, not an invitation to relink on save. */
export const ArticleLinkSuppressed = Mark.create({
  name: 'articleLinkSuppressed', inclusive: false,
  parseHTML() { return [{ tag: 'span[data-no-article-link]' }]; },
  renderHTML() { return ['span', { 'data-no-article-link': 'true' }, 0]; },
});

export function manuscriptExtensions(getArticle: ArticleLinkOptions['getArticle'] = () => undefined) {
  return [StarterKit.configure({ link: false, heading: false, horizontalRule: false, codeBlock: false, code: false }),
    ManuscriptTextStyle, ManuscriptParagraphStyle, ManuscriptPageBreak,
    ArticleLink.configure({ getArticle }), ArticleLinkSuppressed];
}

/** Only marks change: selection positions, text, whitespace, and other formatting are preserved. */
export function reconcileArticleLinks(transaction: Transaction, articles: Article[]): Transaction {
  const link = transaction.doc.type.schema.marks.articleLink;
  const suppressed = transaction.doc.type.schema.marks.articleLinkSuppressed;
  const original = transaction.doc;
  original.descendants((node, pos) => {
    if (!node.isText) return;
    for (const mark of node.marks) {
      if (mark.type === link && mark.attrs.source === 'auto') transaction.removeMark(pos, pos + node.nodeSize, mark);
    }
  });
  original.descendants((block, pos) => {
    if (!block.isTextblock) return true;
    let text = '';
    const protectedRanges: { from: number; to: number }[] = [];
    block.forEach((child, offset) => {
      // Hard breaks and inline atoms are boundaries, not collapsible name whitespace.
      text += child.isText ? child.text : '\ufffc'.repeat(child.nodeSize);
      if (child.marks.some(mark => mark.type === suppressed || (mark.type === link && mark.attrs.source !== 'auto'))) {
        protectedRanges.push({ from: offset, to: offset + child.nodeSize });
      }
    });
    for (const match of findArticleMatches(text, articles)) {
      if (protectedRanges.some(range => range.from < match.to && range.to > match.from)) continue;
      transaction.addMark(pos + 1 + match.from, pos + 1 + match.to, link.create({ articleId: match.articleId, source: 'auto' }));
    }
    return false;
  });
  return transaction;
}

export function parseManuscript(html: string, schema: Schema): ProseMirrorNode {
  const container = document.createElement('div');
  container.innerHTML = html;
  return ProseMirrorDOMParser.fromSchema(schema).parse(container, { preserveWhitespace: 'full' });
}

/** Covers every chapter, including those not mounted while the author is in chapter/bible view. */
export function linkProjectArticles(project: Project): Project {
  const schema = getSchema(manuscriptExtensions(id => project.articles.find(article => article.id === id)));
  let changed = false;
  const scenes = project.scenes.map(scene => {
    const doc = parseManuscript(scene.html, schema);
    const transaction = reconcileArticleLinks(EditorState.create({ doc, schema }).tr, project.articles);
    if (transaction.doc.eq(doc)) return scene;
    const container = document.createElement('div');
    container.append(DOMSerializer.fromSchema(schema).serializeFragment(transaction.doc.content));
    changed = true;
    return { ...scene, html: container.innerHTML };
  });
  return changed ? { ...project, scenes } : project;
}
