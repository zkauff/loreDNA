import { describe, expect, it } from 'vitest';
import { getSchema } from '@tiptap/core';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { history, undo, redo, closeHistory } from '@tiptap/pm/history';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { manuscriptExtensions, reconcileArticleLinks } from '../src/lib/articleLinks';
import { capturePassage, mapPassage, applyPassageRewrite, relevantCanon } from '../src/lib/tuneUp';
import { seedProject } from '../src/data';
import { AI_LIMITS } from '../src/lib/ai';

const schema = getSchema(manuscriptExtensions());
const text = (value: string, marks: Parameters<typeof schema.text>[1] = []) => schema.text(value, marks);
const paragraph = (...children: ProseMirrorNode[]) => schema.nodes.paragraph.create(null, children);
const doc = (...children: ProseMirrorNode[]) => schema.nodes.doc.create(null, children);
const selected = (content: ProseMirrorNode, from: number, to: number) => EditorState.create({
  doc: content, schema, selection: TextSelection.create(content, from, to), plugins: [history()],
});
const mara = seedProject.articles.find(article => article.id === 'mara')!;

describe('AI passage anchoring', () => {
  it('captures only a real selection and limits nearby context', () => {
    const state = selected(doc(paragraph(text('a'.repeat(2000) + 'Selected' + 'z'.repeat(2000)))), 2001, 2009);
    const passage = capturePassage(state)!;
    expect(passage.text).toBe('Selected');
    expect(passage.before).toHaveLength(AI_LIMITS.context);
    expect(passage.after).toHaveLength(AI_LIMITS.context);
    expect(capturePassage(state.apply(state.tr.setSelection(TextSelection.create(state.doc, 1))))).toBeNull();
  });

  it('tracks edits before and after the selection without replacing neighbors', () => {
    let state = selected(doc(paragraph(text('before target after'))), 8, 14);
    const captured = capturePassage(state)!;
    const tr = state.tr.insertText('new ', 1).insertText('!', 24);
    const mapped = mapPassage(captured, tr);
    state = state.apply(tr);
    expect(mapped.invalid).toBe(false);
    expect(state.apply(applyPassageRewrite(state, mapped, 'replacement', [])!).doc.textContent).toBe('new before replacement after!');
  });

  it('preserves insertions at the exact selection boundaries', () => {
    let state = selected(doc(paragraph(text('a target z'))), 3, 9);
    const tr = state.tr.insertText('before ', 3).insertText(' after', 16);
    const mapped = mapPassage(capturePassage(state)!, tr);
    state = state.apply(tr);
    expect(mapped.invalid).toBe(false);
    expect(state.apply(applyPassageRewrite(state, mapped, 'new', [])!).doc.textContent).toBe('a before new after z');
  });

  it('ignores automatic link and formatting changes', () => {
    const state = selected(doc(paragraph(text('Mara returned.'))), 1, 15);
    const tr = reconcileArticleLinks(state.tr.addMark(1, 5, schema.marks.bold.create()), [mara]);
    expect(mapPassage(capturePassage(state)!, tr).invalid).toBe(false);
  });

  it('invalidates edits inside a passage even if later edits restore the same text', () => {
    const state = selected(doc(paragraph(text('before target after'))), 8, 14);
    const tr = state.tr.insertText('x', 10).delete(10, 11);
    const mapped = mapPassage(capturePassage(state)!, tr);
    expect(tr.doc.eq(state.doc)).toBe(true);
    expect(mapped.invalid).toBe(true);
    expect(applyPassageRewrite(state, mapped, 'new', [])).toBeNull();
  });

  it('invalidates whole-document replacement and rejects stale original text', () => {
    const state = selected(doc(paragraph(text('a target z'))), 3, 9);
    const passage = capturePassage(state)!;
    const tr = state.tr.replaceWith(0, state.doc.content.size, paragraph(text('another manuscript')));
    expect(mapPassage(passage, tr).invalid).toBe(true);
    expect(applyPassageRewrite(state.apply(tr), passage, 'new', [])).toBeNull();
  });

  it('includes only bounded relevant established canon, including manual links', () => {
    const state = selected(doc(paragraph(text('her', [schema.marks.articleLink.create({ articleId: mara.id })]))), 1, 4);
    const passage = capturePassage(state)!;
    const notes = relevantCanon(passage, [mara, ...seedProject.articles.filter(article => article.id !== mara.id)]);
    expect(notes).toHaveLength(1);
    expect(notes[0].name).toBe(mara.name);
    expect(notes[0].note.length).toBeLessThanOrEqual(AI_LIMITS.note);
    expect(relevantCanon(passage, [{ ...mara, status: 'draft' }])).toEqual([]);
    expect(relevantCanon({ ...passage, text: 'Mara', linkedIds: [] }, [mara])).toHaveLength(1);
  });
});

describe('applying a reviewed AI rewrite', () => {
  it('preserves unselected text, boundary whitespace and shared emphasis', () => {
    const bold = schema.marks.bold.create();
    const state = selected(doc(paragraph(text('Before '), text('old wording ', [bold]), text('after.'))), 8, 20);
    const next = state.apply(applyPassageRewrite(state, capturePassage(state)!, 'new phrasing', [])!);
    expect(next.doc.textContent).toBe('Before new phrasing after.');
    expect(next.doc.firstChild!.child(1).marks).toEqual([bold]);
    expect(next.doc.firstChild!.lastChild!.marks).toEqual([]);
  });

  it('does not smear mixed emphasis or manual links across the replacement', () => {
    const state = selected(doc(paragraph(text('Mara', [schema.marks.bold.create(), schema.marks.articleLink.create({ articleId: mara.id })]), text(' returned.'))), 1, 15);
    const next = state.apply(applyPassageRewrite(state, capturePassage(state)!, 'Mara came home.', [mara])!);
    expect(next.doc.firstChild!.firstChild!.marks.map(mark => mark.type.name)).toEqual(['articleLink']);
    expect(next.doc.firstChild!.firstChild!.marks[0].attrs.source).toBe('auto');
    expect(next.doc.firstChild!.lastChild!.marks).toEqual([]);
  });

  it('replaces partial paragraphs, preserves neighbors and represents line breaks safely', () => {
    const state = selected(doc(paragraph(text('Before old')), paragraph(text('words after.'))), 8, 18);
    expect(capturePassage(state)!.text).toBe('old\n\nwords');
    const next = state.apply(applyPassageRewrite(state, capturePassage(state)!, 'new\nline\n\nlast', [])!);
    expect(next.doc).toEqual(doc(paragraph(text('Before new'), schema.nodes.hardBreak.create(), text('line')), paragraph(text('last after.'))));
  });

  it('inserts model markup literally, never as HTML or a link', () => {
    const state = selected(doc(paragraph(text('original'))), 1, 9);
    const rewrite = '<img src=x onerror=alert(1)> **words**';
    const next = state.apply(applyPassageRewrite(state, capturePassage(state)!, rewrite, [])!);
    expect(next.doc.firstChild!.childCount).toBe(1);
    expect(next.doc.textContent).toBe(rewrite);
    expect(next.doc.firstChild!.firstChild!.marks).toEqual([]);
  });

  it('rejects empty or oversized replacements without a destructive edit', () => {
    const state = selected(doc(paragraph(text('original'))), 1, 9);
    expect(applyPassageRewrite(state, capturePassage(state)!, '  ', [])).toBeNull();
    expect(applyPassageRewrite(state, capturePassage(state)!, 'a'.repeat(AI_LIMITS.rewrite + 1), [])).toBeNull();
  });

  it('keeps apply as one undoable step separate from earlier and later typing', () => {
    let state = selected(doc(paragraph(text('original'))), 1, 9);
    state = state.apply(state.tr.insertText('!', 9));
    const before = state.doc;
    const passage = { ...capturePassage(state.apply(state.tr.setSelection(TextSelection.create(state.doc, 1, 9))))! };
    state = state.apply(applyPassageRewrite(state, passage, 'replacement', [])!);
    state = state.apply(closeHistory(state.tr));
    state = state.apply(state.tr.insertText('?', state.doc.content.size - 1));
    const dispatch = (tr: Parameters<typeof state.apply>[0]) => { state = state.apply(tr); };
    expect(undo(state, dispatch)).toBe(true);
    expect(state.doc.textContent).toBe('replacement!');
    expect(undo(state, dispatch)).toBe(true);
    expect(state.doc.eq(before)).toBe(true);
    expect(redo(state, dispatch)).toBe(true);
    expect(state.doc.textContent).toBe('replacement!');
  });
});
