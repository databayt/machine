// chat — an answer's Markdown as blocks and spans. No HTML is ever parsed: what is not understood stays text.
// Pure: node --test src/components/chat/prose.test.ts

export type Block =
  | { kind: "p" | "h"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[]; start: number }
  | { kind: "code"; lang: string; text: string }
  | { kind: "table"; head: string[]; rows: string[][]; align: ("start" | "center" | "end")[] }
  | { kind: "quote"; text: string }
  | { kind: "rule" }

/** The cells of a `| a | b |` line; a pipe inside `code` or after a backslash is text. */
export function cells(line: string): string[] {
  const out: string[] = []
  let cell = ""
  let code = false
  const body = line.trim().replace(/^\|/, "")
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!
    if (c === "\\" && body[i + 1] === "|") {
      cell += "|"
      i++
    } else if (c === "|" && !code) {
      out.push(cell.trim())
      cell = ""
    } else {
      if (c === "`") code = !code
      cell += c
    }
  }
  if (cell.trim()) out.push(cell.trim())
  return out
}

const isRule = (line: string) => line.includes("-") && line.includes("|") && cells(line).every((c) => /^:?-+:?$/.test(c))
const FENCE = /^\s*(`{3,}|~{3,})\s*([\w+-]*)/

/** The blocks of `text`. A code block still being written runs to the end. */
export function proseBlocks(text: string): Block[] {
  const lines = text.split("\n").map((l) => l.trimEnd())
  const out: Block[] = []
  /** A blank line ends a paragraph but not a list. */
  let gap = true
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const fence = FENCE.exec(line)
    if (fence) {
      const body: string[] = []
      for (i++; i < lines.length && !(lines[i]!.trim().startsWith(fence[1]!) && !/[^`~\s]/.test(lines[i]!)); i++) body.push(lines[i]!)
      out.push({ kind: "code", lang: fence[2] ?? "", text: body.join("\n") })
      gap = true
      continue
    }
    if (!line.trim()) {
      gap = true
      continue
    }
    if (line.includes("|") && isRule(lines[i + 1] ?? "")) {
      const head = cells(line)
      const align = cells(lines[i + 1]!).map((c) => (c.endsWith(":") ? (c.startsWith(":") ? "center" : "end") : "start") as "start" | "center" | "end")
      const rows: string[][] = []
      for (i += 2; i < lines.length && lines[i]!.includes("|"); i++) rows.push(cells(lines[i]!))
      i--
      out.push({ kind: "table", head, rows, align })
      gap = true
      continue
    }
    const last = out.at(-1)
    const bullet = /^\s*[-•*]\s+(.*)$/.exec(line)
    const step = /^\s*(\d+)[.)]\s+(.*)$/.exec(line)
    const head = /^#{1,6}\s+(.*)$/.exec(line)
    const quote = /^\s*>\s?(.*)$/.exec(line)
    if (/^\s*([-*_])(\s*\1){2,}$/.test(line)) out.push({ kind: "rule" })
    else if (bullet) {
      if (last?.kind === "ul") last.items.push(bullet[1]!)
      else out.push({ kind: "ul", items: [bullet[1]!] })
    } else if (step) {
      if (last?.kind === "ol") last.items.push(step[2]!)
      else out.push({ kind: "ol", items: [step[2]!], start: Number(step[1]) })
    } else if (head) out.push({ kind: "h", text: head[1]! })
    else if (quote) {
      if (last?.kind === "quote" && !gap) last.text += `\n${quote[1]!}`
      else out.push({ kind: "quote", text: quote[1]! })
    } else if (last?.kind === "p" && !gap) last.text += `\n${line}`
    // A line indented under a list item goes on with it.
    else if ((last?.kind === "ul" || last?.kind === "ol") && /^\s{2,}/.test(line)) last.items[last.items.length - 1] += `\n${line.trim()}`
    else out.push({ kind: "p", text: line })
    gap = false
  }
  return out
}

export type Span = { kind: "text" | "bold" | "italic" | "code"; text: string } | { kind: "link"; text: string; href: string }

const SPAN = /(`+)([^`]|[^`].*?[^`])\1(?!`)|\*\*([^*]+)\*\*|(?<![\w*])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?![\w*])|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()"'`|]+[^\s<>()"'`|.,;:!?،؛؟])/g

/** The spans of a line. Only http and https links are links. */
export function proseSpans(line: string): Span[] {
  const out: Span[] = []
  let at = 0
  for (const m of line.matchAll(SPAN)) {
    if (m.index > at) out.push({ kind: "text", text: line.slice(at, m.index) })
    if (m[2] !== undefined) out.push({ kind: "code", text: m[2] })
    else if (m[3] !== undefined) out.push({ kind: "bold", text: m[3] })
    else if (m[4] !== undefined) out.push({ kind: "italic", text: m[4] })
    else if (m[6] !== undefined) out.push({ kind: "link", text: m[5]!, href: m[6] })
    else out.push({ kind: "link", text: m[7]!, href: m[7]! })
    at = m.index + m[0].length
  }
  if (at < line.length) out.push({ kind: "text", text: line.slice(at) })
  return out
}
