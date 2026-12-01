import { Fragment, type ReactNode } from "react"

// A small, safe Markdown renderer for the preview pane. It builds React elements only: no raw HTML is
// ever inserted, and links are drawn as text (a click must never navigate the app's webview).

const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(__[^_\n]+__)|(\[[^\]\n]+\]\([^)\n]*\))|(\*[^*\n]+\*)|(_[^_\n]+_)/g

function inline(text: string, key = ""): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let i = 0
  for (const m of text.matchAll(INLINE)) {
    const at = m.index ?? 0
    if (at > last) out.push(text.slice(last, at))
    const tok = m[0]
    const k = `${key}${i++}`
    if (tok.startsWith("`")) {
      out.push(
        <code key={k} dir="ltr" className="bg-muted rounded px-1 py-0.5 font-mono text-[0.85em]">
          {tok.slice(1, -1)}
        </code>,
      )
    } else if (tok.startsWith("**") || tok.startsWith("__")) {
      out.push(<strong key={k}>{inline(tok.slice(2, -2), k)}</strong>)
    } else if (tok.startsWith("[")) {
      const close = tok.indexOf("](")
      out.push(
        <span key={k} className="underline decoration-foreground/30 underline-offset-2" title={tok.slice(close + 2, -1)}>
          {inline(tok.slice(1, close), k)}
        </span>,
      )
    } else {
      out.push(<em key={k}>{inline(tok.slice(1, -1), k)}</em>)
    }
    last = at + tok.length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const HEADING = /^(#{1,6})\s+(.*)$/
const BULLET = /^\s*[-*+]\s+(.*)$/
const ORDERED = /^\s*\d+[.)]\s+(.*)$/
const FENCE = /^\s*(```|~~~)/
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/
const TABLE_ROW = /^\s*\|.*\|\s*$/
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/

const headingClass = ["text-2xl", "text-xl", "text-lg", "text-base", "text-sm", "text-sm"]

function cells(row: string): string[] {
  return row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim())
}

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n?/g, "\n").split("\n")
  const blocks: ReactNode[] = []
  let i = 0

  // Front matter: shown as a code block, not parsed.
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((l, n) => n > 0 && l.trim() === "---")
    if (end > 0) {
      blocks.push(<Code key="fm" text={lines.slice(1, end).join("\n")} />)
      i = end + 1
    }
  }

  while (i < lines.length) {
    const line = lines[i]
    const key = `b${i}`
    if (!line.trim()) {
      i++
    } else if (FENCE.test(line)) {
      const fence = line.trim().slice(0, 3)
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++])
      i++
      blocks.push(<Code key={key} text={body.join("\n")} />)
    } else if (HEADING.test(line)) {
      const m = HEADING.exec(line)!
      blocks.push(
        <p key={key} role="heading" aria-level={m[1].length} className={`${headingClass[m[1].length - 1]} mt-3 font-semibold`}>
          {inline(m[2], key)}
        </p>,
      )
      i++
    } else if (RULE.test(line)) {
      blocks.push(<hr key={key} className="border-foreground/10 my-2" />)
      i++
    } else if (line.trimStart().startsWith(">")) {
      const body: string[] = []
      while (i < lines.length && lines[i].trimStart().startsWith(">")) body.push(lines[i++].replace(/^\s*>\s?/, ""))
      blocks.push(
        <blockquote key={key} className="border-foreground/20 text-muted-foreground border-s-2 ps-3">
          {inline(body.join(" "), key)}
        </blockquote>,
      )
    } else if (BULLET.test(line) || ORDERED.test(line)) {
      const ordered = ORDERED.test(line)
      const re = ordered ? ORDERED : BULLET
      const items: string[] = []
      while (i < lines.length && re.test(lines[i])) items.push(re.exec(lines[i++])![1])
      const kids = items.map((t, n) => <li key={n}>{inline(t, `${key}.${n}`)}</li>)
      blocks.push(
        ordered ? (
          <ol key={key} className="list-decimal space-y-1 ps-5">
            {kids}
          </ol>
        ) : (
          <ul key={key} className="list-disc space-y-1 ps-5">
            {kids}
          </ul>
        ),
      )
    } else if (TABLE_ROW.test(line) && TABLE_SEP.test(lines[i + 1] ?? "")) {
      const head = cells(line)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && TABLE_ROW.test(lines[i])) rows.push(cells(lines[i++]))
      blocks.push(
        <div key={key} className="overflow-x-auto">
          <table className="text-start text-xs">
            <thead>
              <tr>
                {head.map((h, n) => (
                  <th key={n} className="border-foreground/10 border-b px-2 py-1 text-start font-semibold">
                    {inline(h, `${key}h${n}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, n) => (
                <tr key={n}>
                  {r.map((c, m) => (
                    <td key={m} className="border-foreground/10 border-b px-2 py-1">
                      {inline(c, `${key}r${n}c${m}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
    } else {
      const body: string[] = []
      while (
        i < lines.length &&
        lines[i].trim() &&
        !FENCE.test(lines[i]) &&
        !HEADING.test(lines[i]) &&
        !BULLET.test(lines[i]) &&
        !ORDERED.test(lines[i]) &&
        !lines[i].trimStart().startsWith(">")
      )
        body.push(lines[i++])
      blocks.push(<p key={key}>{inline(body.join(" "), key)}</p>)
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 text-sm leading-relaxed break-words">
      {blocks.map((b, n) => (
        <Fragment key={n}>{b}</Fragment>
      ))}
    </div>
  )
}

function Code({ text }: { text: string }) {
  return (
    <pre dir="ltr" className="bg-muted overflow-x-auto rounded-lg p-3 text-start font-mono text-xs leading-relaxed">
      {text}
    </pre>
  )
}
