import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { seedProject } from '../src/data';
import { manuscriptExtensions, reconcileArticleLinks } from '../src/lib/articleLinks';

const schema = getSchema(manuscriptExtensions());
const mara = seedProject.articles.find(a => a.id === 'mara')!;
const paragraph = (...content: ProseMirrorNode[]) => schema.nodes.paragraph.create(null, content);
const doc = (...content: ProseMirrorNode[]) => schema.nodes.doc.create(null, content);
const text = (value: string, marks = [] as ReturnType<typeof schema.marks.bold.create>[]) => schema.text(value, marks);
function sync(content: ProseMirrorNode, articles = [mara]) {
  return reconcileArticleLinks(EditorState.create({ doc: content, schema }).tr, articles).doc;
}
function links(content: ProseMirrorNode) {
  const result: { text: string; id: string; source: string }[] = [];
  content.descendants(node => {
    const mark = node.marks.find(m => m.type === schema.marks.articleLink);
    if (node.isText && mark) result.push({ text: node.text!, id: mark.attrs.articleId, source: mark.attrs.source });
  });
  return result;
}

describe('automatic article link marks', () => {
  it('matches across formatting without changing prose or formatting', () => {
    const before = doc(paragraph(text('Mara '), text('Venn', [schema.marks.bold.create()]), text(' arrived.')));
    const after = sync(before);
    expect(after.textContent).toBe(before.textContent);
    expect(links(after).map(link => link.text).join('')).toBe('Mara Venn');
    expect(after.firstChild!.child(1).marks.some(mark => mark.type === schema.marks.bold)).toBe(true);
  });

  it('preserves manual targets even if a different article matches the text', () => {
    const manual = schema.marks.articleLink.create({ articleId: 'iven' });
    const before = doc(paragraph(text('Mara', [manual]), text(' Venn')));
    expect(links(sync(before))).toEqual([{ text: 'Mara', id: 'iven', source: 'manual' }]);
  });

  it('refreshes auto links after title or alias changes and removes stale marks', () => {
    const before = sync(doc(paragraph(text('Mara Venn met Mara.'))));
    const renamed = { ...mara, name: 'Marin Venn', aliases: ['Marin'] };
    expect(links(sync(before, [renamed]))).toEqual([]);
    expect(sync(before, [renamed]).textContent).toBe(before.textContent);
  });

  it('leaves explicitly unlinked text alone but still links other occurrences', () => {
    const before = doc(paragraph(text('Mara', [schema.marks.articleLinkSuppressed.create()]), text(' met Mara.')));
    expect(links(sync(before))).toEqual([{ text: 'Mara', id: 'mara', source: 'auto' }]);
    expect(sync(before).firstChild!.firstChild!.marks[0].type.name).toBe('articleLinkSuppressed');
  });

  it('does not join a name across paragraphs or hard breaks', () => {
    const article = { ...mara, aliases: [] };
    expect(links(sync(doc(paragraph(text('Mara')), paragraph(text('Venn'))), [article]))).toEqual([]);
    expect(links(sync(doc(paragraph(text('Mara'), schema.nodes.hardBreak.create(), text('Venn'))), [article]))).toEqual([]);
  });

  it('leaves an existing text selection at the same positions', () => {
    const before = doc(paragraph(text('Mara Venn arrived.')));
    const state = EditorState.create({ doc: before, schema, selection: TextSelection.create(before, 1, 10) });
    const transaction = reconcileArticleLinks(state.tr, [mara]);
    expect(transaction.selection.from).toBe(1);
    expect(transaction.selection.to).toBe(10);
  });

  it('is idempotent and removes automatic links when no articles match', () => {
    const once = sync(doc(paragraph(text('Mara Venn arrived.'))));
    expect(sync(once).eq(once)).toBe(true);
    expect(links(sync(once, []))).toEqual([]);
  });

  it('does not rewrite manually chosen links when automatic matches disappear', () => {
    const before = doc(paragraph(text('the clockmaker', [schema.marks.articleLink.create({ articleId: 'mara' })])));
    expect(sync(before, []).eq(before)).toBe(true);
  });
});
