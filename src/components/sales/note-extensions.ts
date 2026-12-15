// sales — the Tiptap pieces of the note: the words as one paragraph per line, each drawn in its own direction, and the length limit.
import { Extension } from "@tiptap/react"
import type { Node } from "@tiptap/pm/model"
import { Plugin } from "@tiptap/pm/state"
import { Decoration, DecorationSet } from "@tiptap/pm/view"

import { lineDirs, toText } from "./note-pure"

/** The most a message may hold; the same as the field it replaces. */
export const NOTE_MAX = 4000

/** One paragraph per line, a blank line a paragraph with nothing in it. */
export const docLines = (doc: Node): string[] => {
  const lines: string[] = []
  doc.forEach((p) => lines.push(p.textContent))
  return lines
}

export const docText = (doc: Node): string => toText(docLines(doc))

/** The doc for `lines`, as Tiptap takes it. */
export const linesDoc = (lines: readonly string[]) => ({
  type: "doc",
  content: lines.map((l) => (l ? { type: "paragraph", content: [{ type: "text", text: l }] } : { type: "paragraph" })),
})

/** Each line carries its own `dir`: the browser's own guess has nothing to go by on an empty line, a dash or a `{school}` blank, and
 * puts the caret on the wrong side of them. A typed edit that would pass the limit is refused. */
export const Note = Extension.create({
  name: "note",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        filterTransaction: (tr, state) => !tr.docChanged || docText(tr.doc).length <= Math.max(NOTE_MAX, docText(state.doc).length),
        props: {
          decorations: ({ doc }) => {
            const dirs = lineDirs(docLines(doc))
            const marks: Decoration[] = []
            doc.forEach((p, at, i) => marks.push(Decoration.node(at, at + p.nodeSize, { dir: dirs[i] ?? "ltr" })))
            return DecorationSet.create(doc, marks)
          },
        },
      }),
    ]
  },
})
