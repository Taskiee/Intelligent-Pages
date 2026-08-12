"use client";

import { forwardRef, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

type Props = {
  html: string;
  onChange: (html: string) => void;
  className?: string;
};

const RichTextEditor = forwardRef<HTMLDivElement, Props>(function RichTextEditor(
  { html, onChange, className },
  ref
) {
  // Explicit `| null` in the type param (not just the initial value) selects
  // the MutableRefObject overload of useRef — otherwise TS infers a
  // read-only RefObject and the manual assignment below won't compile.
  const innerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (innerRef.current && innerRef.current.innerHTML !== html) {
      innerRef.current.innerHTML = html;
    }
  }, [html]);

  function exec(command: string, value?: string) {
    document.execCommand(command, false, value);
    innerRef.current?.focus();
    if (innerRef.current) onChange(innerRef.current.innerHTML);
  }

  function insertTable() {
    const rows = 2;
    const cols = 2;
    let table = '<table style="border-collapse:collapse;width:100%"><tbody>';
    for (let r = 0; r < rows; r++) {
      table += "<tr>";
      for (let c = 0; c < cols; c++) {
        table += '<td style="border:1px solid #e4ddcf;padding:6px"><br/></td>';
      }
      table += "</tr>";
    }
    table += "</tbody></table><p><br/></p>";
    exec("insertHTML", table);
  }

  return (
    <div className={cn("flex h-full flex-col", className)}>
      <div className="flex flex-wrap gap-1 border-b border-line bg-paper px-2 py-1.5 dark:border-neutral-700 dark:bg-neutral-800">
        <ToolbarButton onClick={() => exec("bold")} label="B" title="Bold" bold />
        <ToolbarButton onClick={() => exec("italic")} label="I" title="Italic" italic />
        <ToolbarButton onClick={() => exec("underline")} label="U" title="Underline" underline />
        <Divider />
        <ToolbarButton onClick={() => exec("insertUnorderedList")} label="• List" title="Bulleted list" />
        <ToolbarButton onClick={() => exec("insertOrderedList")} label="1. List" title="Numbered list" />
        <ToolbarButton onClick={insertTable} label="⊞" title="Insert table" />
        <Divider />
        <ToolbarButton onClick={() => exec("undo")} label="↶" title="Undo" />
        <ToolbarButton onClick={() => exec("redo")} label="↷" title="Redo" />
      </div>
      <div
        ref={(node) => {
          innerRef.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) ref.current = node;
        }}
        contentEditable
        suppressContentEditableWarning
        onInput={(e) => onChange((e.target as HTMLDivElement).innerHTML)}
        className="focus-ring flex-1 overflow-auto px-4 py-3 text-sm leading-relaxed text-ink outline-none dark:text-neutral-100 [&_table]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
      />
    </div>
  );
});

export default RichTextEditor;

function ToolbarButton({
  onClick,
  label,
  title,
  bold,
  italic,
  underline,
}: {
  onClick: () => void;
  label: string;
  title: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={title}
      className={cn(
        "focus-ring rounded px-2 py-1 text-xs text-ink/70 hover:bg-white dark:text-neutral-300 dark:hover:bg-neutral-700",
        bold && "font-bold",
        italic && "italic",
        underline && "underline"
      )}
    >
      {label}
    </button>
  );
}

function Divider() {
  return <span className="mx-1 w-px self-stretch bg-line dark:bg-neutral-700" />;
}
