"use client";

import { useEffect, useRef } from "react";
import { EditorContent, Node, mergeAttributes, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import { TableKit } from "@tiptap/extension-table";
import { TextStyleKit } from "@tiptap/extension-text-style";
import { Bold, Highlighter, Italic, List, ListOrdered, Palette, Redo2, Table2, TextQuote, Underline, Undo2 } from "lucide-react";
import { readStamp, stampHref, stampLabel, type Stamp } from "@/lib/stamps";
import { cn } from "@/lib/utils";

const FONTS = ["Times New Roman", "Arial", "Calibri"];
// Office fonts aren't on every device, so each names its metric-compatible twin.
const FONT_STACK: Record<string, string> = {
  "Times New Roman": '"Times New Roman", Tinos, "Liberation Serif", serif',
  Arial: 'Arial, Arimo, "Liberation Sans", sans-serif',
  Calibri: "Calibri, Carlito, sans-serif",
};
const INKS = [["Default", ""], ["Red", "#d64545"], ["Orange", "#c9730a"], ["Green", "#2c9063"], ["Blue", "#3b82c4"], ["Purple", "#8b63c9"]];
const MARKS = [["None", ""], ["Yellow", "#ffe27a"], ["Green", "#b9ecc4"], ["Blue", "#bcdcfb"], ["Pink", "#fbc9de"]];

/** A time in a video. It's one piece, so it can't be half edited. */
const StampNode = Node.create({
  name: "stamp",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ video: { default: "", rendered: false }, t: { default: 0, rendered: false }, index: { default: 0, rendered: false } }),
  parseHTML: () => [{ tag: "a[data-stamp]", getAttrs: (el) => readStamp((n) => el.getAttribute(n)) ?? false }],
  renderHTML({ node, HTMLAttributes }) {
    const s = node.attrs as Stamp;
    return ["a", mergeAttributes(HTMLAttributes, { "data-stamp": s.video, "data-t": String(s.t), ...(s.index ? { "data-i": String(s.index) } : {}), href: stampHref(s) }), stampLabel(s)];
  },
  renderText: ({ node }) => stampLabel(node.attrs as Stamp),
});

type Props = {
  html: string;
  onChange: (html: string) => void;
  placeholder?: string;
  onEditor?: (editor: Editor | null) => void;
  /** Handles a pressed time. Without it, or when it returns false, the video opens at that time. */
  onStamp?: (stamp: Stamp) => boolean;
};
export default function NotesEditor({ html, onChange, placeholder, onEditor, onStamp }: Props) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2] }, codeBlock: false, code: false, link: false }),
      Highlight.configure({ multicolor: true }),
      TextStyleKit.configure({ backgroundColor: false, fontSize: false, lineHeight: false }),
      StampNode,
      TableKit.configure({ table: { resizable: false } }),
    ],
    content: html,
    editorProps: { scrollThreshold: 20, scrollMargin: 28, attributes: { "aria-label": "Notes", role: "textbox", "aria-multiline": "true" } },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });

  const tell = useRef(onEditor);
  tell.current = onEditor;
  useEffect(() => {
    tell.current?.(editor);
    return () => tell.current?.(null);
  }, [editor]);
  function press(e: React.MouseEvent) {
    const link = (e.target as HTMLElement).closest?.("a[data-stamp]");
    const s = link && readStamp((n) => link.getAttribute(n));
    if (s) {
      e.preventDefault();
      // A full load, because the video page has its own security headers.
      if (!onStamp?.(s)) window.location.assign(stampHref(s));
    } else if (e.target === e.currentTarget) editor?.commands.focus("end");
  }

  // Text sent from the book arrives through `html`; typing already matches it.
  useEffect(() => {
    if (!editor || (editor.isEmpty ? "" : editor.getHTML()) === html) return;
    editor.commands.setContent(html, { emitUpdate: false });
    editor.view.dom.parentElement?.parentElement?.scrollTo({ top: 1e6 });
  }, [editor, html]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {editor && <Toolbar editor={editor} />}
      <div className="notes-editor relative min-h-0 flex-1 cursor-text overflow-auto text-[15px]" onClick={press}>
        {placeholder && !html && <p aria-hidden className="pointer-events-none absolute left-4 top-3.5 leading-[1.6] text-muted">{placeholder}</p>}
        <EditorContent editor={editor} className="h-full [&>div]:h-full" />
      </div>
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"), italic: e.isActive("italic"), underline: e.isActive("underline"),
      bullets: e.isActive("bulletList"), numbers: e.isActive("orderedList"), table: e.isActive("table"), quote: e.isActive("blockquote"),
      block: e.isActive("heading", { level: 1 }) ? "1" : e.isActive("heading", { level: 2 }) ? "2" : "p",
      font: FONTS.find((f) => String(e.getAttributes("textStyle").fontFamily ?? "").replace(/"/g, "").startsWith(f)) ?? "",
      ink: (e.getAttributes("textStyle").color as string) ?? "", mark: (e.getAttributes("highlight").color as string) ?? "",
      undo: e.can().undo(), redo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();
  const tool = (label: string, icon: React.ReactNode, on: boolean | null, action: () => void, disabled = false) => (
    <button key={label} type="button" title={label} aria-label={label} aria-pressed={on ?? undefined} disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={action} className={cn("btn btn-quiet h-8 min-h-8 w-8 px-0", on && "btn-on")}>{icon}</button>
  );
  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-b border-line p-1.5">
      <select aria-label="Text style" className="field h-8 min-h-8 px-1.5" value={s.block} onChange={(e) => (e.target.value === "p" ? run().setParagraph().run() : run().setHeading({ level: Number(e.target.value) as 1 | 2 }).run())}>
        <option value="p">Normal text</option><option value="1">Heading</option><option value="2">Subheading</option>
      </select>
      <select aria-label="Font" className="field h-8 min-h-8 w-[7.5rem] px-1.5" value={s.font} onChange={(e) => (e.target.value ? run().setFontFamily(FONT_STACK[e.target.value]).run() : run().unsetFontFamily().run())}>
        <option value="">Default font</option>{FONTS.map((f) => <option key={f}>{f}</option>)}
      </select>
      {tool("Bold", <Bold size={16} />, s.bold, () => run().toggleBold().run())}
      {tool("Italic", <Italic size={16} />, s.italic, () => run().toggleItalic().run())}
      {tool("Underline", <Underline size={16} />, s.underline, () => run().toggleUnderline().run())}
      <Swatches label="Text colour" icon={<Palette size={16} />} options={INKS} value={s.ink} onPick={(c) => (c ? run().setColor(c).run() : run().unsetColor().run())} />
      <Swatches label="Highlight" icon={<Highlighter size={16} />} options={MARKS} value={s.mark} onPick={(c) => (c ? run().setHighlight({ color: c }).run() : run().unsetHighlight().run())} />
      {tool("Bulleted list", <List size={16} />, s.bullets, () => run().toggleBulletList().run())}
      {tool("Numbered list", <ListOrdered size={16} />, s.numbers, () => run().toggleOrderedList().run())}
      {tool("Quote", <TextQuote size={16} />, s.quote, () => run().toggleBlockquote().run())}
      {tool("Insert table", <Table2 size={16} />, null, () => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(), s.table)}
      {tool("Undo", <Undo2 size={16} />, null, () => run().undo().run(), !s.undo)}
      {tool("Redo", <Redo2 size={16} />, null, () => run().redo().run(), !s.redo)}
      {s.table && (
        <div className="flex w-full flex-wrap gap-1 pt-1 text-xs">
          {([["Add row", () => run().addRowAfter().run()], ["Add column", () => run().addColumnAfter().run()], ["Delete row", () => run().deleteRow().run()], ["Delete column", () => run().deleteColumn().run()], ["Delete table", () => run().deleteTable().run()]] as const).map(([label, fn]) => (
            <button key={label} type="button" onMouseDown={(e) => e.preventDefault()} onClick={fn} className="btn min-h-7 px-2 text-xs">{label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function Swatches({ label, icon, options, value, onPick }: { label: string; icon: React.ReactNode; options: string[][]; value: string; onPick: (c: string) => void }) {
  return (
    <label title={label} className="relative inline-flex h-8 w-8 items-center justify-center rounded-md hover:bg-raised focus-within:outline focus-within:outline-2 focus-within:outline-accent">
      {icon}
      <span className="absolute bottom-0.5 h-1 w-4 rounded-full" style={{ background: value || "transparent" }} />
      <select aria-label={label} className="absolute inset-0 cursor-pointer opacity-0" value={value} onChange={(e) => onPick(e.target.value)}>
        {options.map(([name, color]) => <option key={name} value={color}>{name}</option>)}
      </select>
    </label>
  );
}
