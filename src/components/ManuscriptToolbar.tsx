import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Italic, Underline, Strikethrough, Undo2, Redo2, List, ListOrdered, IndentIncrease, Pilcrow, Quote, Scissors } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { DEFAULT_FONT_SIZE, DEFAULT_LINE_HEIGHT, DEFAULT_INDENT } from '../lib/manuscriptFormatting';

export function ManuscriptToolbar({ editor, title }: { editor: Editor; title: string }) {
  const state = useEditorState({ editor, selector: ({ editor: e }) => ({
    bold: e.isActive('bold'), italic: e.isActive('italic'), underline: e.isActive('underline'), strike: e.isActive('strike'),
    bullet: e.isActive('bulletList'), ordered: e.isActive('orderedList'), quote: e.isActive('blockquote'),
    canUndo: e.can().undo(), canRedo: e.can().redo(),
    fontSize: e.getAttributes('textStyle').fontSize ?? DEFAULT_FONT_SIZE,
    alignment: e.getAttributes('paragraph').textAlign ?? 'left',
    indent: e.getAttributes('paragraph').firstLineIndent ?? DEFAULT_INDENT,
    lineHeight: e.getAttributes('paragraph').lineHeight ?? DEFAULT_LINE_HEIGHT,
  }) });
  const button = (label: string, Icon: LucideIcon, action: () => void, active?: boolean, disabled = false) =>
    <button type="button" aria-label={label} title={label} aria-pressed={active} disabled={disabled}
      onMouseDown={event => event.preventDefault()} onClick={action}><Icon size={16} aria-hidden="true" /></button>;
  const sizes = [...new Set([8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72, Number(state.fontSize)])].sort((a,b) => a-b);
  return <div className="manuscript-toolbar" role="group" aria-label={`Format ${title}`}>
    <div className="format-group">
      {button('Undo (Ctrl/Cmd+Z)', Undo2, () => { editor.chain().focus().undo().run(); }, undefined, !state.canUndo)}
      {button('Redo (Ctrl/Cmd+Shift+Z)', Redo2, () => { editor.chain().focus().redo().run(); }, undefined, !state.canRedo)}
    </div>
    <div className="format-group">
      <label className="font-size-control"><span>Size</span><select aria-label="Font size" value={state.fontSize}
        onChange={event => editor.chain().focus().setMark('textStyle', { fontSize: Number(event.target.value) }).run()}>
        {sizes.map(size => <option key={size} value={size}>{size} pt</option>)}
      </select></label>
      {button('Bold (Ctrl/Cmd+B)', Bold, () => { editor.chain().focus().toggleBold().run(); }, state.bold)}
      {button('Italic (Ctrl/Cmd+I)', Italic, () => { editor.chain().focus().toggleItalic().run(); }, state.italic)}
      {button('Underline (Ctrl/Cmd+U)', Underline, () => { editor.chain().focus().toggleUnderline().run(); }, state.underline)}
      {button('Strikethrough', Strikethrough, () => { editor.chain().focus().toggleStrike().run(); }, state.strike)}
    </div>
    <div className="format-group">
      {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight], ['justify', AlignJustify]] as const).map(([align, Icon]) =>
        <span key={align}>{button(`Align ${align}`, Icon, () => { editor.chain().focus().updateAttributes('paragraph', { textAlign: align }).run(); }, state.alignment === align)}</span>)}
      {button('First-line indent (½ inch)', IndentIncrease, () => { editor.chain().focus().updateAttributes('paragraph', { firstLineIndent: state.indent ? 0 : DEFAULT_INDENT }).run(); }, state.indent > 0, state.bullet || state.ordered)}
      <select aria-label="Line spacing" title="Line spacing" value={state.lineHeight}
        onChange={event => editor.chain().focus().updateAttributes('paragraph', { lineHeight: Number(event.target.value) }).run()}>
        {[...new Set([1, 1.15, 1.5, 2, 2.5, 3, Number(state.lineHeight)])].sort((a,b) => a-b).map(value => <option value={value} key={value}>{value}× spacing</option>)}
      </select>
    </div>
    <div className="format-group">
      {button('Bulleted list', List, () => { editor.chain().focus().toggleBulletList().run(); }, state.bullet)}
      {button('Numbered list', ListOrdered, () => { editor.chain().focus().toggleOrderedList().run(); }, state.ordered)}
      {button('Block quote', Quote, () => { editor.chain().focus().toggleBlockquote().run(); }, state.quote)}
      {button('Insert page break (Ctrl/Cmd+Enter)', Scissors, () => { editor.chain().focus().insertContent({ type: 'pageBreak' }).run(); })}
      {button('Reset text and paragraph formatting', Pilcrow, () => { editor.chain().focus()
        .unsetMark('bold').unsetMark('italic').unsetMark('underline').unsetMark('strike').unsetMark('textStyle')
        .updateAttributes('paragraph', { textAlign: 'left', lineHeight: DEFAULT_LINE_HEIGHT, firstLineIndent: DEFAULT_INDENT }).run(); })}
    </div>
  </div>;
}
