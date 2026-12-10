// composer — the Tiptap extensions the composer and the signature editor share.
import Image from "@tiptap/extension-image"
import Placeholder from "@tiptap/extension-placeholder"
import { TextStyleKit } from "@tiptap/extension-text-style"
import { type Editor, mergeAttributes, Node } from "@tiptap/react"
import StarterKit from "@tiptap/starter-kit"

/** The signature block: a div marked `data-signature`, so a change of From can find it and swap it. */
export const Signature = Node.create({
  name: "signature",
  group: "block",
  content: "block+",
  defining: true,
  parseHTML: () => [{ tag: "div[data-signature]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-signature": "true" }), 0],
})

export function extensions(placeholder: string) {
  return [
    // StarterKit v3 already carries Link, Underline, lists and blockquote.
    StarterKit.configure({ heading: false, codeBlock: false, link: { openOnClick: false, autolink: true } }),
    TextStyleKit,
    Image.configure({ inline: true, allowBase64: false }),
    Placeholder.configure({ placeholder }),
    Signature,
  ]
}

/** Finds the signature block: its start and end in the document, or null. */
export function findSignature(editor: Editor): { from: number; to: number } | null {
  let found: { from: number; to: number } | null = null
  editor.state.doc.descendants((node, pos) => {
    if (found) return false
    if (node.type.name === "signature") {
      found = { from: pos, to: pos + node.nodeSize }
      return false
    }
    return true
  })
  return found
}

/** Puts `html` (a signature block, or "" to remove it) in place. A new block goes at `at`: "end", or "after-lead" (above the quote). */
export function setSignature(editor: Editor, html: string, at: "end" | "after-lead"): void {
  const existing = findSignature(editor)
  const chain = editor.chain().setMeta("addToHistory", false).setMeta("signature", true)
  if (existing) {
    if (html) chain.insertContentAt({ from: existing.from, to: existing.to }, html).run()
    else chain.deleteRange(existing).run()
    return
  }
  if (!html) return
  const doc = editor.state.doc
  const pos = at === "after-lead" && doc.childCount > 1 ? doc.child(0).nodeSize : doc.content.size
  chain.insertContentAt(pos, html).run()
}

const BLOCKS = new Set(["paragraph", "listItem", "signature"])

/** The editor as plain text: one line per paragraph, "> " before the quote, "- " / "1. " before list items. */
export function plainText(editor: Editor): string {
  const lines: string[] = []
  const walk = (node: import("@tiptap/pm/model").Node, prefix: string) => {
    const name = node.type.name
    if (name === "bulletList" || name === "orderedList") {
      let n = 1
      node.forEach((li) => {
        const mark = name === "bulletList" ? "- " : `${n++}. `
        lines.push(prefix + mark + li.textBetween(0, li.content.size, "\n", "\n").replace(/\n/g, "\n" + prefix + "  "))
      })
    } else if (name === "blockquote") node.forEach((c) => walk(c, prefix + "> "))
    else if (name === "signature") node.forEach((c) => walk(c, prefix))
    else if (BLOCKS.has(name) || node.isTextblock) lines.push(prefix + node.textBetween(0, node.content.size, "\n", "\n"))
    else node.forEach((c) => walk(c, prefix))
  }
  editor.state.doc.forEach((n) => walk(n, ""))
  return lines.join("\n").replace(/^--[ \t]*$/gm, "-- ").replace(/\n{3,}/g, "\n\n").trimEnd()
}
