import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core';

export const DEFAULT_FONT_SIZE = 12;
export const DEFAULT_LINE_HEIGHT = 1.5;
export const DEFAULT_INDENT = 36; // half an inch, in points

/** Normalize pasted CSS dimensions to points; never retain arbitrary inline CSS. */
export function points(value: string, min: number, max: number): number | null {
  const match = value.trim().match(/^([\d.]+)(pt|px|in|cm|mm)$/i);
  if (!match) return null;
  const factors: Record<string, number> = { pt: 1, px: .75, in: 72, cm: 72 / 2.54, mm: 72 / 25.4 };
  const size = Number(match[1]) * factors[match[2].toLowerCase()];
  return Number.isFinite(size) && size >= min && size <= max ? Math.round(size * 100) / 100 : null;
}

export const ManuscriptTextStyle = Mark.create({
  name: 'textStyle',
  addAttributes() {
    return { fontSize: {
      default: null,
      parseHTML: element => points(element.style.fontSize, 8, 72),
      renderHTML: attrs => attrs.fontSize ? { style: `font-size: ${attrs.fontSize}pt` } : {},
    } };
  },
  parseHTML() { return [{ tag: 'span', getAttrs: element => points(element.style.fontSize, 8, 72) !== null ? {} : false }]; },
  renderHTML({ HTMLAttributes }) { return ['span', mergeAttributes(HTMLAttributes), 0]; },
});

export const ManuscriptParagraphStyle = Extension.create({
  name: 'manuscriptParagraphStyle',
  addGlobalAttributes() {
    return [{ types: ['paragraph'], attributes: {
      textAlign: {
        default: 'left',
        parseHTML: element => ['left', 'center', 'right', 'justify'].includes(element.style.textAlign) ? element.style.textAlign : 'left',
        renderHTML: attrs => ({ style: `text-align: ${attrs.textAlign}` }),
      },
      firstLineIndent: {
        default: DEFAULT_INDENT,
        parseHTML: element => element.style.textIndent === '0' ? 0 : points(element.style.textIndent, 0, 144) ?? DEFAULT_INDENT,
        renderHTML: attrs => ({ style: `text-indent: ${attrs.firstLineIndent}pt` }),
      },
      lineHeight: {
        default: DEFAULT_LINE_HEIGHT,
        parseHTML: element => {
          const value = Number(element.style.lineHeight);
          return value >= 1 && value <= 3 ? value : DEFAULT_LINE_HEIGHT;
        },
        renderHTML: attrs => ({ style: `line-height: ${attrs.lineHeight}` }),
      },
    } }];
  },
});

export const ManuscriptPageBreak = Node.create({
  name: 'pageBreak', group: 'block', atom: true,
  parseHTML() { return [{ tag: 'div[data-page-break]' }]; },
  renderHTML() { return ['div', { 'data-page-break': 'true', class: 'manuscript-page-break', 'aria-label': 'Page break' }]; },
  addKeyboardShortcuts() { return { 'Mod-Enter': () => this.editor.commands.insertContent({ type: this.name }) }; },
});
