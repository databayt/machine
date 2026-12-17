"use client"

// chat — an answer as ChatGPT sets it: paragraphs, bold heads, bullets, steps, tables, code and links
import { Fragment, memo } from "react"

import { cn } from "@/lib/utils"
import { openExternal } from "../brainstorm/actions"
import { type Span, proseBlocks, proseSpans } from "./prose-pure"

function SpanView({ s }: { s: Span }) {
  if (s.kind === "bold") return <strong className="font-semibold">{inline(s.text)}</strong>
  if (s.kind === "italic") return <em>{inline(s.text)}</em>
  if (s.kind === "code")
    return (
      <code dir="ltr" className="rounded-md bg-foreground/5 px-1.5 py-0.5 font-mono text-[0.875em] break-words">
        {s.text}
      </code>
    )
  if (s.kind === "link")
    return (
      <a
        href={s.href}
        onClick={(e) => {
          // The window is the app: a link opens in the person's browser.
          e.preventDefault()
          void openExternal(s.href).catch(() => {})
        }}
        className="break-words underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground"
      >
        {s.text}
      </a>
    )
  return <Fragment>{s.text}</Fragment>
}

function inline(line: string) {
  return proseSpans(line).map((s, i) => <SpanView key={i} s={s} />)
}

/** Memoized: while an answer streams, the turns above it are not parsed again. */
export const Prose = memo(function Prose({ text, className }: { text: string; className?: string }) {
  return (
    <div dir="auto" className={cn("space-y-3 text-start leading-[inherit] text-foreground", className)}>
      {proseBlocks(text).map((b, i) => {
        switch (b.kind) {
          case "ul":
            return (
              <ul key={i} className="list-disc space-y-1.5 ps-6 marker:text-foreground">
                {b.items.map((item, j) => (
                  <li key={j} className="whitespace-pre-wrap break-words">{inline(item)}</li>
                ))}
              </ul>
            )
          case "ol":
            return (
              <ol key={i} start={b.start} className="list-decimal space-y-2 ps-6 marker:text-foreground">
                {b.items.map((item, j) => (
                  <li key={j} className="whitespace-pre-wrap break-words ps-1">{inline(item)}</li>
                ))}
              </ol>
            )
          case "h":
            return (
              <h3 key={i} className="pt-2 text-[1.15em] font-semibold leading-snug">
                {inline(b.text)}
              </h3>
            )
          case "code":
            return (
              <pre key={i} dir="ltr" className="overflow-x-auto rounded-xl bg-foreground/5 px-4 py-3 text-start font-mono text-[13px] leading-6">
                <code>{b.text}</code>
              </pre>
            )
          case "table":
            return (
              <div key={i} className="overflow-x-auto">
                <table className="w-full border-collapse text-[0.94em]">
                  <thead>
                    <tr className="border-b">
                      {b.head.map((c, j) => (
                        <th key={j} style={{ textAlign: b.align[j] ?? "start" }} className="py-2 pe-4 align-bottom font-semibold">{inline(c)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j} className="border-b border-border/60 last:border-0">
                        {b.head.map((_, k) => (
                          <td key={k} style={{ textAlign: b.align[k] ?? "start" }} className="py-2 pe-4 align-top">{inline(r[k] ?? "")}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          case "quote":
            return (
              <blockquote key={i} className="whitespace-pre-wrap break-words border-s-2 ps-4 text-muted-foreground">
                {inline(b.text)}
              </blockquote>
            )
          case "rule":
            return <hr key={i} className="border-border/60" />
          default:
            return (
              <p key={i} className="whitespace-pre-wrap break-words">
                {inline(b.text)}
              </p>
            )
        }
      })}
    </div>
  )
})
