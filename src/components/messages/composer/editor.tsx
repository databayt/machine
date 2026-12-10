"use client"

// composer — the Tiptap editor: one component for the message body and for a signature. Direction follows each paragraph's
// first strong letter (unicode-bidi: plaintext), so an Arabic line and an English line sit side by side in one message.
import { EditorContent, type Editor, useEditor } from "@tiptap/react"
import { useEffect } from "react"

import { cn } from "@/lib/utils"

import { extensions } from "./extensions"

export const PROSE = cn(
  "[&_.ProseMirror]:min-h-full [&_.ProseMirror]:outline-none [&_.ProseMirror]:text-[15px] [&_.ProseMirror]:leading-6",
  "[&_.ProseMirror_:is(p,li,blockquote)]:[unicode-bidi:plaintext] [&_.ProseMirror_p]:my-0 [&_.ProseMirror_p]:min-h-6",
  "[&_.ProseMirror_blockquote]:border-s-2 [&_.ProseMirror_blockquote]:border-border [&_.ProseMirror_blockquote]:ps-3 [&_.ProseMirror_blockquote]:text-muted-foreground [&_.ProseMirror_blockquote]:my-1",
  "[&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_:is(ul,ol)]:ps-6 [&_.ProseMirror_:is(ul,ol)]:my-1",
  "[&_.ProseMirror_a]:text-primary [&_.ProseMirror_a]:underline [&_.ProseMirror_img]:inline-block [&_.ProseMirror_img]:max-w-full",
  "[&_.ProseMirror_[data-signature]]:mt-3",
  "[&_.ProseMirror_p.is-editor-empty:first-child::before]:pointer-events-none [&_.ProseMirror_p.is-editor-empty:first-child::before]:float-start [&_.ProseMirror_p.is-editor-empty:first-child::before]:h-0 [&_.ProseMirror_p.is-editor-empty:first-child::before]:text-muted-foreground [&_.ProseMirror_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
)

export function RichEditor({
  initialHtml,
  placeholder,
  label,
  className,
  autoFocus,
  onEditor,
  onEdit,
}: {
  initialHtml: string
  placeholder: string
  label: string
  className?: string
  autoFocus?: boolean
  /** The editor, once it exists (null again when the component goes); pass a stable function, a state setter. */
  onEditor?: (editor: Editor | null) => void
  /** Fires on a change the person made; a signature swap or the first load do not count. */
  onEdit?: (editor: Editor) => void
}) {
  const editor = useEditor({
    extensions: extensions(placeholder),
    content: initialHtml,
    immediatelyRender: false,
    autofocus: autoFocus ? "start" : false,
    editorProps: { attributes: { dir: "auto", role: "textbox", "aria-label": label, "aria-multiline": "true" } },
    onUpdate: ({ editor: e, transaction }) => {
      if (!transaction.getMeta("signature")) onEdit?.(e)
    },
  })

  useEffect(() => {
    onEditor?.(editor)
    return () => onEditor?.(null)
  }, [editor, onEditor])

  return <EditorContent editor={editor} className={cn(PROSE, className)} />
}
