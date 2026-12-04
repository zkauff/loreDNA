import { Fragment, Slice, type Mark, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { closeHistory } from '@tiptap/pm/history';
import type { Article } from '../types';
import { AI_LIMITS, type CanonNote } from './ai';
import { findArticleMatches } from './articleMatching';
import { reconcileArticleLinks } from './articleLinks';

export interface SelectedPassage {
  from: number; to: number; text: string; before: string; after: string;
  linkedIds: string[]; invalid: boolean;
}

const passageText = (doc: ProseMirrorNode, from: number, to: number) => doc.textBetween(from, to, '\n\n', '\n');

export function capturePassage(state: EditorState): SelectedPassage | null {
  const { from, to } = state.selection;
  if (!(state.selection instanceof TextSelection) || from === to) return null;
  const text = passageText(state.doc, from, to);
  if (!text.trim()) return null;
  const ids = new Set<string>();
  state.doc.nodesBetween(from, to, node => {
    node.marks.forEach(mark => { if (mark.type.name === 'articleLink' && mark.attrs.articleId) ids.add(mark.attrs.articleId); });
  });
  return { from, to, text, invalid: false, linkedIds: [...ids],
    before: passageText(state.doc, Math.max(0, from - AI_LIMITS.context), from).slice(-AI_LIMITS.context),
    after: passageText(state.doc, to, Math.min(state.doc.content.size, to + AI_LIMITS.context)).slice(0, AI_LIMITS.context) };
}

/** Marks-only autosaves are harmless. Edits through the passage permanently invalidate it. */
export function mapPassage(passage: SelectedPassage, transaction: Transaction): SelectedPassage {
  if (passage.invalid || !transaction.docChanged) return passage;
  let { from, to } = passage;
  let invalid = false;
  for (const map of transaction.mapping.maps) {
    map.forEach((start, end) => {
      if (start === end ? start > from && start < to : start < to && end > from) invalid = true;
    });
    from = map.map(from, 1);
    to = map.map(to, -1);
  }
  if (from >= to || passageText(transaction.doc, from, to) !== passage.text) invalid = true;
  return { ...passage, from, to, invalid };
}

export function relevantCanon(passage: SelectedPassage, articles: Article[]): CanonNote[] {
  const canon = articles.filter(article => article.status !== 'draft');
  const ids = new Set([...passage.linkedIds, ...findArticleMatches(passage.text, canon).map(match => match.articleId)]);
  return canon.filter(article => ids.has(article.id)).slice(0, AI_LIMITS.canon).map(article => ({
    name: article.name.slice(0, 160),
    note: [article.summary, ...article.facts.map(fact => `${fact.label}: ${fact.value}`), ...article.body]
      .filter(Boolean).join('\n').slice(0, AI_LIMITS.note),
  }));
}

export function applyPassageRewrite(state: EditorState, passage: SelectedPassage, rewrite: string, articles: Article[]): Transaction | null {
  if (passage.invalid || !rewrite.trim() || rewrite.length > AI_LIMITS.rewrite || passage.to > state.doc.content.size
    || passageText(state.doc, passage.from, passage.to) !== passage.text) return null;
  // Preserve shared emphasis, but never spread an article link across the new passage.
  let marks: readonly Mark[] | undefined;
  state.doc.nodesBetween(passage.from, passage.to, node => {
    if (!node.isText) return;
    const emphasis = node.marks.filter(mark => ['bold', 'italic', 'strike', 'underline', 'textStyle'].includes(mark.type.name));
    marks = marks === undefined ? emphasis : marks.filter(mark => emphasis.some(other => mark.eq(other)));
  });
  // Models sometimes trim selections: retain whitespace where the passage meets unselected prose.
  const leading = passage.text.match(/^\s*/)?.[0] ?? '';
  const trailing = passage.text.match(/\s*$/)?.[0] ?? '';
  const replacement = leading + rewrite.trim().replace(/\r\n?/g, '\n') + trailing;
  const paragraphAttrs = state.doc.resolve(passage.from).parent.attrs;
  const paragraphs = replacement.split(/\n\n+/).map(paragraph => {
    const content: ProseMirrorNode[] = [];
    paragraph.split('\n').forEach((line, index) => {
      if (index) content.push(state.schema.nodes.hardBreak.create());
      if (line) content.push(state.schema.text(line, marks));
    });
    return state.schema.nodes.paragraph.create(paragraphAttrs, content);
  });
  const transaction = closeHistory(state.tr).replaceRange(passage.from, passage.to, new Slice(Fragment.fromArray(paragraphs), 1, 1));
  reconcileArticleLinks(transaction, articles);
  return transaction.scrollIntoView();
}
