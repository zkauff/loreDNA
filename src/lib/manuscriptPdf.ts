import { getSchema } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { Content, ContentText, TDocumentDefinitions } from 'pdfmake/interfaces';
import { manuscriptExtensions, parseManuscript } from './articleLinks';
import { DEFAULT_FONT_SIZE, DEFAULT_INDENT, DEFAULT_LINE_HEIGHT } from './manuscriptFormatting';
import type { Project } from '../types';

export interface ManuscriptPageOptions { pageSize: 'LETTER' | 'A4'; sceneId?: string }

function inlineContent(node: ProseMirrorNode): ContentText[] {
  const result: ContentText[] = [];
  node.forEach(child => {
    if (child.type.name === 'hardBreak') { result.push({ text: '\n' }); return; }
    if (!child.isText) return;
    const run: ContentText = { text: child.text ?? '' };
    const decorations: ('underline' | 'lineThrough')[] = [];
    for (const mark of child.marks) {
      if (mark.type.name === 'bold') run.bold = true;
      if (mark.type.name === 'italic') run.italics = true;
      if (mark.type.name === 'underline') decorations.push('underline');
      if (mark.type.name === 'strike') decorations.push('lineThrough');
      if (mark.type.name === 'textStyle' && mark.attrs.fontSize) run.fontSize = mark.attrs.fontSize;
      // Article links and link-suppression marks are editor features, not manuscript content.
    }
    if (decorations.length) run.decoration = decorations;
    result.push(run);
  });
  return result.length ? result : [{ text: ' ' }];
}

/** Shared by export and page preview. Explicit breaks attach to the next real block. */
export function manuscriptBlocks(node: ProseMirrorNode, inList = false): Content[] {
  const blocks: Content[] = [];
  let nextPage = false;
  node.forEach(child => {
    if (child.type.name === 'pageBreak') { nextPage = true; return; }
    let block: Content;
    if (child.type.name === 'paragraph') {
      const alignment = child.attrs.textAlign ?? 'left';
      block = {
        text: inlineContent(child), alignment,
        leadingIndent: inList || alignment === 'center' || alignment === 'right' ? 0 : child.attrs.firstLineIndent ?? DEFAULT_INDENT,
        lineHeight: child.attrs.lineHeight ?? DEFAULT_LINE_HEIGHT, margin: [0, 0, 0, 6],
        preserveLeadingSpaces: true, preserveTrailingSpaces: true,
      };
    } else if (child.type.name === 'bulletList' || child.type.name === 'orderedList') {
      const items: Content[] = [];
      child.forEach(item => items.push({ stack: manuscriptBlocks(item, true) }));
      block = child.type.name === 'bulletList' ? { ul: items, margin: [18, 0, 0, 6] }
        : { ol: items, start: child.attrs.start ?? 1, margin: [18, 0, 0, 6] };
    } else {
      block = { stack: manuscriptBlocks(child, inList), margin: child.type.name === 'blockquote' ? [18, 6, 18, 6] : 0 };
    }
    if (nextPage && blocks.length) block.pageBreak = 'before';
    nextPage = false;
    blocks.push(block);
  });
  return blocks;
}

export function manuscriptDefinition(project: Project, options: ManuscriptPageOptions): TDocumentDefinitions {
  const schema = getSchema(manuscriptExtensions());
  const scenes = options.sceneId ? project.scenes.filter(scene => scene.id === options.sceneId) : project.scenes;
  const content: Content[] = [];
  scenes.forEach((scene, index) => {
    const heading: Content[] = [];
    if (index === 0) {
      heading.push({ text: project.title, fontSize: 26, alignment: 'center', margin: [0, 0, 0, 8] });
      if (project.subtitle) heading.push({ text: project.subtitle, fontSize: 12, italics: true, alignment: 'center', margin: [0, 0, 0, 20] });
    }
    heading.push({ text: `Chapter ${scene.chapter}`, fontSize: 10, color: '#656565', margin: [0, 12, 0, 6] },
      { text: scene.title, fontSize: 20, margin: [0, 0, 0, 20] });
    content.push({ stack: heading, unbreakable: true, ...(index > 0 ? { pageBreak: 'before' as const } : {}) });
    content.push(...manuscriptBlocks(parseManuscript(scene.html, schema)));
  });
  return {
    info: { title: project.title, creator: 'loreDNA' },
    pageSize: options.pageSize, pageMargins: [72, 60, 72, 60],
    defaultStyle: { font: 'Manuscript', fontSize: DEFAULT_FONT_SIZE, color: '#242424', lineHeight: DEFAULT_LINE_HEIGHT },
    content,
    footer: (page, count) => ({ text: `${page} / ${count}`, fontSize: 9, color: '#777777', alignment: 'center', margin: [0, 18, 0, 0] }),
  };
}

export async function createManuscriptPdf(project: Project, options: ManuscriptPageOptions): Promise<Blob> {
  const { default: pdfMake } = await import('pdfmake/build/pdfmake');
  const font = (style: string) => new URL(`${import.meta.env.BASE_URL}fonts/LiberationSerif-${style}.ttf`, document.baseURI).href;
  pdfMake.addFonts({ Manuscript: { normal: font('Regular'), bold: font('Bold'), italics: font('Italic'), bolditalics: font('BoldItalic') } });
  return pdfMake.createPdf(manuscriptDefinition(project, options)).getBlob();
}

export function pdfFilename(title: string): string {
  return `${title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'loreDNA'}-manuscript.pdf`;
}
