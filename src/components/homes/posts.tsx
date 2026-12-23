"use client"

// homes — Marketing > social > TikTok: what went to the page today, what is still queued, and Post now.
import { useState } from "react"

import { type T, Muted, Pill, word } from "../support/parts"
import { copy, queueStates } from "./config"
import { Ask, type Doing } from "./parts"
import { clock } from "./pure"
import type { Posts } from "./types"

export function PostsView({ posts, isAr, t, busy, doing }: { posts: Posts; isAr: boolean; t: T; busy: boolean; doing: Doing }) {
  const [asking, setAsking] = useState(false)
  return (
    <div className="flex flex-col gap-2 font-sans">
      <div className="flex items-center gap-3">
        <span className="text-muted-foreground min-w-0 flex-1 text-xs tabular-nums">
          {posts.posted.length} / {posts.perDay} {t(copy.today)}
        </span>
        <Pill disabled={busy} onClick={() => setAsking(true)}>
          {t(copy.postNow)}
        </Pill>
      </div>
      {posts.failure ? (
        <p dir="auto" className="text-destructive text-xs">
          {posts.failure.code} · {posts.failure.why}
        </p>
      ) : null}
      {posts.posted.length + posts.queue.length === 0 ? <Muted>{t(copy.empty)}</Muted> : null}
      <ul className="divide-foreground/10 flex flex-col divide-y">
        {posts.posted.map((p) => (
          <Line key={p.code} code={p.code} note={`${t(copy.posted)} ${clock(p.at)}`} end={p.views === null ? "" : `${p.views} ${t(copy.views)}`} />
        ))}
        {posts.queue.map((q) => (
          <Line key={q.code} code={q.code} note={q.why ?? word(queueStates, q.state, t)} end="" />
        ))}
      </ul>
      <Ask
        question={asking ? t(copy.postAsk) : null}
        isAr={isAr}
        t={t}
        onYes={() => {
          setAsking(false)
          doing("post")
        }}
        onClose={() => setAsking(false)}
      />
    </div>
  )
}

function Line({ code, note, end }: { code: string; note: string; end: string }) {
  return (
    <li className="flex min-w-0 items-center gap-3 py-2">
      <span className="shrink-0 text-sm tabular-nums" dir="ltr">
        {code}
      </span>
      <span dir="auto" className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
        {note}
      </span>
      <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{end}</span>
    </li>
  )
}
