// readiness — the guide's Markdown, parsed. A small subset on purpose (no dependency): paragraphs,
// "- " and "1." lists, fenced code, and inline `code`, **bold** and [text](https://link). Pure: no React
// (node --test src/components/readiness/guide-pure.test.ts).
import type { Guide } from "./types.ts"

export type Inline = { t: "text" | "code" | "bold"; v: string } | { t: "link"; v: string; href: string }
export type Block =
  | { t: "p"; i: Inline[] }
  | { t: "ul" | "ol"; items: Inline[][] }
  | { t: "code"; v: string }

const INLINE = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g
const FENCE = "```"

/** Inline spans of one line; links are http(s) only. */
export function inline(text: string): Inline[] {
  const out: Inline[] = []
  let at = 0
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) out.push({ t: "text", v: text.slice(at, m.index) })
    if (m[1] !== undefined) out.push({ t: "code", v: m[1] })
    else if (m[2] !== undefined) out.push({ t: "bold", v: m[2] })
    else out.push({ t: "link", v: m[3], href: m[4] })
    at = m.index + m[0].length
  }
  if (at < text.length) out.push({ t: "text", v: text.slice(at) })
  return out
}

/** Blocks of a guide's Markdown; anything unknown is a paragraph, so nothing is ever dropped. */
export function blocks(md: string): Block[] {
  const out: Block[] = []
  const lines = md.replace(/\r\n?/g, "\n").split("\n")
  let para: string[] = []
  let list: { t: "ul" | "ol"; items: Inline[][] } | null = null
  const flush = () => {
    if (para.length) out.push({ t: "p", i: inline(para.join(" ")) })
    para = []
    if (list) out.push(list)
    list = null
  }
  for (let n = 0; n < lines.length; n++) {
    const line = lines[n]
    if (line.trim().startsWith(FENCE)) {
      flush()
      const body: string[] = []
      for (n++; n < lines.length && !lines[n].trim().startsWith(FENCE); n++) body.push(lines[n])
      out.push({ t: "code", v: body.join("\n") })
      continue
    }
    const item = /^\s*(?:([-*])|(\d+)[.)])\s+(.*)$/.exec(line)
    if (item) {
      const t = item[1] ? "ul" : "ol"
      if (para.length || (list && list.t !== t)) flush()
      list ??= { t, items: [] }
      list.items.push(inline(item[3]))
    } else if (!line.trim()) flush()
    else {
      if (list) flush()
      para.push(line.trim())
    }
  }
  flush()
  return out
}

/** The guide's text in the page's language, falling back to the other; empty when it has none. */
export function guideText(g: Pick<Guide, "en" | "ar">, isAr: boolean): string {
  return ((isAr ? g.ar || g.en : g.en || g.ar) ?? "").trim()
}

/** A link the app may open: http(s), no spaces or control characters. */
export function safeUrl(url: string | null | undefined): string | null {
  return url && /^https?:\/\/[^\s\u0000-\u001f]+$/.test(url) && url.length <= 2048 ? url : null
}
