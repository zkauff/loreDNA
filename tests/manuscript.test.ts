// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { getSchema, Editor } from '@tiptap/core';
import { DOMSerializer } from '@tiptap/pm/model';
import { EditorState, TextSelection } from '@tiptap/pm/state';
import { manuscriptExtensions, parseManuscript, linkProjectArticles } from '../src/lib/articleLinks';
import { manuscriptBlocks, manuscriptDefinition, pdfFilename } from '../src/lib/manuscriptPdf';
import { points } from '../src/lib/manuscriptFormatting';
import { applyPassageRewrite, capturePassage } from '../src/lib/tuneUp';
import { parseProjectJson } from '../src/lib/storage';
import { seedProject } from '../src/data';
import { readFile, writeFile } from 'node:fs/promises';

const schema = getSchema(manuscriptExtensions());
const richHtml = '<p style="text-align: justify; text-indent: 0pt; line-height: 2"><span style="font-size: 18pt"><strong><em>Mara</em></strong> waited by the sea.</span></p><div data-page-break="true"></div><ol start="3"><li><p><u>The first clue.</u></p><ul><li><p><s>A false lead.</s></p></li></ul></li></ol>';

describe('manuscript formatting and persistence', () => {
  it('gives existing and newly created paragraphs a half-inch first-line indent', () => {
    const doc = parseManuscript('<p>Start here.</p>', schema);
    expect(doc.firstChild?.attrs).toMatchObject({ firstLineIndent: 36, textAlign: 'left', lineHeight: 1.5 });
    const editor = new Editor({ extensions: manuscriptExtensions(), content: '<p>Start here.</p>' });
    editor.commands.setTextSelection(12);
    editor.commands.splitBlock();
    expect(editor.state.doc.lastChild?.attrs.firstLineIndent).toBe(36);
    editor.destroy();
  });

  it('round-trips font sizes, emphasis, paragraph settings, lists, and page breaks', () => {
    const doc = parseManuscript(richHtml, schema);
    const container = document.createElement('div');
    container.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
    expect(parseManuscript(container.innerHTML, schema).eq(doc)).toBe(true);
    expect(doc.firstChild?.attrs).toMatchObject({ firstLineIndent: 0, textAlign: 'justify', lineHeight: 2 });
    expect(doc.firstChild?.firstChild?.marks.map(mark => mark.type.name)).toEqual(expect.arrayContaining(['bold', 'italic', 'textStyle']));
    expect(doc.firstChild?.firstChild?.marks.find(mark => mark.type.name === 'textStyle')?.attrs.fontSize).toBe(18);
    expect(doc.child(1).type.name).toBe('pageBreak');
  });

  it('keeps all typography through automatic linking and a JSON backup restore', () => {
    const project = structuredClone(seedProject);
    project.scenes[0].html = richHtml;
    const linked = linkProjectArticles(project);
    const restored = parseProjectJson(JSON.stringify(linked));
    expect(restored).not.toBeNull();
    const html = restored!.scenes[0].html;
    expect(html).toContain('data-article-id="mara"');
    const node = parseManuscript(html, schema);
    expect(node.firstChild?.attrs).toMatchObject({ firstLineIndent: 0, textAlign: 'justify', lineHeight: 2 });
    expect(node.firstChild?.firstChild?.marks.find(mark => mark.type.name === 'textStyle')?.attrs.fontSize).toBe(18);
    expect(node.child(1).type.name).toBe('pageBreak');
  });

  it('normalizes safe pasted point, pixel, and inch dimensions', () => {
    expect(points('24px', 8, 72)).toBe(18);
    expect(points('0.5in', 0, 144)).toBe(36);
    expect(points('900pt', 8, 72)).toBeNull();
    expect(points('12pt; color:red', 8, 72)).toBeNull();
    expect(points('calc(2em)', 8, 72)).toBeNull();
  });

  it('retains shared font size and paragraph settings in an AI replacement', () => {
    const doc = parseManuscript('<p style="line-height:2;text-indent:0pt;text-align:center"><span style="font-size:18pt"><em>Old words</em></span></p>', schema);
    const state = EditorState.create({ doc, selection: TextSelection.create(doc, 1, 10) });
    const transaction = applyPassageRewrite(state, capturePassage(state)!, 'New words\n\nAnother paragraph', [])!;
    const next = state.apply(transaction).doc;
    expect(next.lastChild?.attrs).toMatchObject({ lineHeight: 2, firstLineIndent: 0, textAlign: 'center' });
    expect(next.lastChild?.firstChild?.marks.find(mark => mark.type.name === 'textStyle')?.attrs.fontSize).toBe(18);
  });
});

describe('formatted manuscript PDF', () => {
  it('exports typographic runs and structural lists without story-bible links', () => {
    const doc = parseManuscript(richHtml, schema);
    const blocks = manuscriptBlocks(doc);
    expect(blocks[0]).toMatchObject({ alignment: 'justify', leadingIndent: 0, lineHeight: 2,
      text: [expect.objectContaining({ text: 'Mara', fontSize: 18, bold: true, italics: true }), expect.anything()] });
    expect(blocks[1]).toMatchObject({ start: 3, pageBreak: 'before', ol: [expect.objectContaining({ stack: expect.any(Array) })] });
    const linked = parseManuscript('<p><a data-article-id="private-article">Mara</a></p>', schema);
    expect(JSON.stringify(manuscriptBlocks(linked))).not.toContain('private-article');
  });

  it('indents only the first line, and suppresses indentation in lists and centered text', () => {
    expect(manuscriptBlocks(parseManuscript('<p>Text.</p>', schema))[0]).toMatchObject({ leadingIndent: 36 });
    expect(manuscriptBlocks(parseManuscript('<p style="text-align:center">Text.</p>', schema))[0]).toMatchObject({ leadingIndent: 0 });
    expect(manuscriptBlocks(parseManuscript('<p>Text.</p>', schema), true)[0]).toMatchObject({ leadingIndent: 0 });
  });

  it('exports the selected chapter and keeps private notes and metadata out', () => {
    const project = structuredClone(seedProject);
    const selected = project.scenes[1];
    selected.html = '<p>Selected chapter prose.</p>';
    project.articles[0].body = ['PRIVATE BIBLE TEXT'];
    const definition = manuscriptDefinition(project, { pageSize: 'A4', sceneId: selected.id });
    const result = JSON.stringify(definition);
    expect(definition.pageSize).toBe('A4');
    expect(result).toContain('Selected chapter prose.');
    expect(result).not.toContain('PRIVATE BIBLE TEXT');
    expect(result).not.toContain(project.scenes[0].title);
    expect(result).not.toContain(selected.pov);
    expect(pdfFilename('Sea / Sky')).toBe('sea-sky-manuscript.pdf');
  });

  it('generates a real multipage PDF with embedded regular, bold, and italic fonts', async () => {
    const { default: pdfMake } = await import('pdfmake/build/pdfmake');
    const fonts = ['Regular', 'Bold', 'Italic', 'BoldItalic'];
    const vfs = Object.fromEntries(await Promise.all(fonts.map(async style => [style, (await readFile(`public/fonts/LiberationSerif-${style}.ttf`)).toString('base64')])));
    pdfMake.addVirtualFileSystem(vfs);
    pdfMake.addFonts({ Manuscript: { normal: 'Regular', bold: 'Bold', italics: 'Italic', bolditalics: 'BoldItalic' } });
    const project = structuredClone(seedProject);
    project.title = 'The Quiet Observatory';
    project.subtitle = 'A manuscript formatting study';
    project.scenes = [{ ...project.scenes[0], title: 'The Last Light', html: richHtml
      + Array.from({ length: 42 }, (_, i) => `<p>Passage ${i + 1}. The light crossed the empty observatory. Beyond the glass, a quiet sea carried the last colors of evening toward a distant shore. She opened the notebook and began again, carefully preserving every word.</p>`).join('')
      + '<p>FINAL MANUSCRIPT SENTENCE.</p>' }, { ...project.scenes[1], title: 'Morning', html: '<p>A new chapter begins here.</p>' }];
    const bytes = await pdfMake.createPdf(manuscriptDefinition(project, { pageSize: 'LETTER' })).getBuffer();
    expect(Buffer.from(bytes).subarray(0, 5).toString()).toBe('%PDF-');
    expect(bytes.length).toBeGreaterThan(15000);
    if (process.env.MANUSCRIPT_QA_PDF) await writeFile(process.env.MANUSCRIPT_QA_PDF, bytes);
  }, 20000);
});
