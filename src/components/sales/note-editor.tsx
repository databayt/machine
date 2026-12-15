"use client"

// sales — the words of the note, edited as Tiptap does it: one paragraph per line, so a click, a caret and a Return belong to the
// line they are on (a text field guessed each line's direction and failed on empty lines, dashes and `{school}` blanks). The text
// stays plain. Return carries a list on, ⌘/Ctrl+Return saves, a paste keeps its blank lines, and the page follows the caret
// between the floating buttons, as Notes keeps it above the keyboard.
import { useEffect, useRef, type RefObject } from "react"
import { EditorContent, useEditor } from "@tiptap/react"
import { splitBlock } from "@tiptap/pm/commands"
import { Fragment, Slice } from "@tiptap/pm/model"
import type { EditorView } from "@tiptap/pm/view"
import StarterKit from "@tiptap/starter-kit"

import { cn } from "@/lib/utils"

import { docText, linesDoc, Note } from "./note-extensions"
import { onReturn, toLines } from "./note-pure"

type Props = { text: string; page: RefObject<HTMLDivElement | null>; onText: (text: string) => void; onSave: () => void }

/** The page's points the buttons cover, top and bottom. */
const TOP = 112
const BOTTOM = 104

/** Scrolls the page, and only the page, so the caret's line sits between the buttons. */
function follow(view: EditorView, box: HTMLDivElement | null) {
  if (!box) return
  const line = view.coordsAtPos(view.state.selection.head)
  const frame = box.getBoundingClientRect()
  // Screen pixels; the phone may be drawn scaled.
  const scale = frame.height / box.clientHeight || 1
  const top = (line.top - frame.top) / scale
  const under = (line.bottom - frame.top) / scale - (box.clientHeight - BOTTOM)
  if (under > 0) box.scrollTop += under
  else if (top < TOP) box.scrollTop -= TOP - top
}

export function NoteEditor({ text, page, onText, onSave }: Props) {
  const on = useRef({ onText, onSave })
  useEffect(() => {
    on.current = { onText, onSave }
  })

  const editor = useEditor({
    // Only paragraphs and undo: no formatting is ever kept.
    extensions: [StarterKit.configure({ blockquote: false, bold: false, bulletList: false, code: false, codeBlock: false, dropcursor: false, gapcursor: false, hardBreak: false, heading: false, horizontalRule: false, italic: false, link: false, listItem: false, listKeymap: false, orderedList: false, strike: false, trailingNode: false, underline: false }), Note],
    content: linesDoc(toLines(text)),
    immediatelyRender: false,
    onUpdate: ({ editor: e }) => on.current.onText(docText(e.state.doc)),
    editorProps: {
      attributes: { role: "textbox", "aria-label": "Edit message", "aria-multiline": "true" },
      handleScrollToSelection: (view) => {
        follow(view, page.current)
        return true
      },
      handleDOMEvents: { keyup: (view, e) => void (/^(Arrow|Page|Home|End)/.test(e.key) && follow(view, page.current)) },
      handleKeyDown: (view, e) => {
        // Inside the chat box's React tree: no key of the editor's may reach it.
        e.stopPropagation()
        if (e.key !== "Enter" || e.isComposing) return false
        if (e.metaKey || e.ctrlKey) {
          on.current.onSave()
          return true
        }
        const { state } = view
        const { $from, empty } = state.selection
        const edit = empty && !e.shiftKey ? onReturn($from.parent.textContent, $from.parentOffset, $from.parentOffset) : null
        const at = $from.start()
        if (edit && !edit.insert) view.dispatch(state.tr.delete(at + edit.from, at + edit.to).scrollIntoView())
        else if (edit) view.dispatch(state.tr.split($from.pos).insertText(edit.insert.slice(1)).scrollIntoView())
        else splitBlock(state, (tr) => view.dispatch(tr.scrollIntoView()))
        return true
      },
      // The words as they are: one paragraph a line, blank lines kept, nothing else of what was copied.
      handlePaste: (view, e) => {
        const words = e.clipboardData?.getData("text/plain")
        if (words == null) return false
        const { schema, tr } = view.state
        const paragraphs = toLines(words).map((l) => schema.nodes.paragraph.create(null, l ? schema.text(l) : null))
        view.dispatch(tr.replaceSelection(new Slice(Fragment.from(paragraphs), 1, 1)).scrollIntoView())
        return true
      },
      clipboardTextSerializer: ({ content }) => {
        const lines: string[] = []
        content.forEach((p) => lines.push(p.textContent))
        return lines.join("\n")
      },
    },
  })

  // Opens at the top with the caret before the first word.
  useEffect(() => {
    if (!editor) return
    editor.commands.focus("start", { scrollIntoView: false })
    page.current?.scrollTo(0, 0)
  }, [editor, page])

  return (
    <EditorContent
      editor={editor}
      className={cn(
        "min-h-full text-[17px] leading-[28px] tracking-[-0.2px] text-[#454545] caret-[#e3ac06] dark:text-[#e5e5e5]",
        "[&_.ProseMirror]:min-h-full [&_.ProseMirror]:px-[25px] [&_.ProseMirror]:pt-[153px] [&_.ProseMirror]:pb-[120px] [&_.ProseMirror]:break-words [&_.ProseMirror]:whitespace-pre-wrap [&_.ProseMirror]:caret-[#e3ac06] [&_.ProseMirror]:outline-none [&_.ProseMirror]:selection:bg-[#f5bd00]/30",
        "[&_.ProseMirror_p]:m-0 [&_.ProseMirror_p]:min-h-[28px]",
      )}
    />
  )
}
