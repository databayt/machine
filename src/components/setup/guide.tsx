"use client"

// setup — a step's guide: its Markdown in the person's language, code spans left-to-right, and a
// "Read more" link when the catalog gives a doc. Links open outside the app, like the rest of it.
import type { ReactNode } from "react"

import { openExternal } from "../brainstorm/actions"
import { wizard } from "./config"
import { blocks, guideText, safeUrl, type Inline } from "./guide-pure"
import type { Guide } from "./types"

const open = (url: string) => void openExternal(url)

function Spans({ spans }: { spans: Inline[] }): ReactNode {
  return spans.map((s, i) => {
    if (s.t === "code")
      return (
        <code key={i} dir="ltr" className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[0.85em] break-words">
          {s.v}
        </code>
      )
    if (s.t === "bold") return <strong key={i}>{s.v}</strong>
    if (s.t === "link")
      return (
        <a
          key={i}
          href={s.href}
          rel="noreferrer"
          className="underline underline-offset-4"
          onClick={(e) => {
            e.preventDefault()
            open(s.href)
          }}
        >
          {s.v}
        </a>
      )
    return <span key={i}>{s.v}</span>
  })
}

/** The guide, or null when the step has none. */
export function GuideBlock({ guide, isAr }: { guide: Guide | null | undefined; isAr: boolean }) {
  if (!guide) return null
  const text = guideText(guide, isAr)
  const doc = safeUrl(guide.doc)
  const video = safeUrl(guide.video)
  if (!text && !doc && !video) return null
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-background p-4 text-sm leading-relaxed" dir={isAr ? "rtl" : "ltr"}>
      {blocks(text).map((b, i) => {
        if (b.t === "p") return <p key={i}><Spans spans={b.i} /></p>
        if (b.t === "code")
          return (
            <pre key={i} dir="ltr" className="overflow-auto rounded-xl bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
              {b.v}
            </pre>
          )
        const L = b.t === "ul" ? "ul" : "ol"
        return (
          <L key={i} className={(b.t === "ul" ? "list-disc" : "list-decimal") + " ps-5"}>
            {b.items.map((it, j) => (
              <li key={j}><Spans spans={it} /></li>
            ))}
          </L>
        )
      })}
      {(doc || video) && (
        <div className="flex flex-wrap gap-3">
          {doc && (
            <button type="button" className="w-fit underline underline-offset-4" onClick={() => open(doc)}>
              {isAr ? wizard.readMore.ar : wizard.readMore.en}
            </button>
          )}
          {video && (
            <button type="button" className="w-fit underline underline-offset-4" onClick={() => open(video)}>
              {isAr ? wizard.watch.ar : wizard.watch.en}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
