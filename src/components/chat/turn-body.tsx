"use client"

// chat — what an agent turn shows between its start and its end: text and tool rows in the order they happened
import { memo } from "react"

import type { Message } from "./message"
import { hideBlocks } from "./block-pure"
import { splitNote } from "./activity-pure"
import { type Part, type ToolPart } from "./parts-pure"
import { Prose } from "./prose"
import { rowsOf } from "./rows-pure"
import { ToolRowView } from "./tool-rows"
import { InfoIcon } from "lucide-react"

const step = (name: string, state: ToolPart["state"]): ToolPart => ({ kind: "tool", id: null, parent: null, name, summary: null, state, preview: "", lines: 0, diff: false })

/** A turn with no ordered parts (a picture, an answer from the front layer): its steps, then its text. */
const plain = (m: Message): Part[] => [...m.tools.map((n) => step(n, "ok")), ...(m.live ? [step(m.live, "run")] : [])]

function Text({ text, streaming }: { text: string; streaming: boolean }) {
  const note = splitNote(streaming ? hideBlocks(text) : text)
  return (
    <>
      {note.note && (
        <p dir="auto" className="flex items-start gap-2 text-sm text-muted-foreground">
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{note.note}</span>
        </p>
      )}
      {/* data-cite: text selected here can be quoted in the composer (Cite). */}
      {note.rest && (
        <div data-cite>
          <Prose text={note.rest} />
        </div>
      )}
    </>
  )
}

export const TurnBody = memo(function TurnBody({ m, isAr }: { m: Message; isAr: boolean }) {
  const parts = m.parts?.length ? m.parts : plain(m)
  const rows = rowsOf(parts, isAr)
  return (
    <>
      {rows.map((r, i) => (r.kind === "text" ? <Text key={i} text={r.text} streaming={!!m.streaming} /> : <ToolRowView key={i} row={r} isAr={isAr} />))}
      {m.text && !rows.some((r) => r.kind === "text") && <Text text={m.text} streaming={!!m.streaming} />}
    </>
  )
})
