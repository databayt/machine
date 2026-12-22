"use client"

// textbook — the free links found for a book's lessons. A person opens them, takes out the wrong ones and publishes a
// chapter at a time. Nothing here reaches a student before that click.
import { useCallback, useEffect, useState } from "react"
import { ExternalLink } from "lucide-react"

import { cn } from "@/lib/utils"

import { openUrl } from "../sales/actions"
import { ErrorLine, Muted, Pill, type T, word } from "../support/parts"
import { approve, loadMaterials } from "./actions"
import { copy, kinds } from "./config"
import type { Chapter } from "./pure"

export function MaterialsView({ id, t }: { id: string; t: T }): React.JSX.Element | null {
  const [chapters, setChapters] = useState<Chapter[] | null>(null)
  const [drop, setDrop] = useState<ReadonlySet<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  const load = useCallback(() => loadMaterials(id).then(setChapters, (e) => setError(String(e))), [id])
  useEffect(() => void load(), [load])

  const toggle = (m: string) =>
    setDrop((d) => {
      const next = new Set(d)
      if (!next.delete(m)) next.add(m)
      return next
    })
  const publish = async (c: Chapter) => {
    setBusy(true)
    setError(null)
    try {
      await approve(id, c.chapter, c.lessons.flatMap((l) => l.materials.map((m) => m.id)).filter((m) => drop.has(m)))
      setDone(true)
      await load()
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <ErrorLine error={error} />
      {done ? <Muted>{t(copy.approved)}</Muted> : null}
      {chapters?.length ? <p className="text-sm">{word(kinds, "materials", t)}</p> : null}
      {chapters?.map((c) => {
        const kept = c.lessons.some((l) => l.materials.some((m) => !drop.has(m.id)))
        return (
          <section key={c.chapter} className="flex flex-col gap-2">
            <p dir="auto" className="text-sm font-medium">
              {c.title}
            </p>
            {c.lessons.map((l) => (
              <div key={l.key} className="flex flex-col gap-1">
                <p dir="auto" className="text-muted-foreground text-xs">
                  {l.title}
                </p>
                {l.materials.length ? null : <Muted>{t(copy.noLinks)}</Muted>}
                {l.materials.map((m) => (
                  <div key={m.id} className={cn("flex items-start gap-2 py-1", drop.has(m.id) && "opacity-40")}>
                    <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                      <input type="checkbox" checked={!drop.has(m.id)} disabled={busy} onChange={() => toggle(m.id)} className="accent-foreground mt-1 size-3.5 shrink-0" />
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <bdi className="text-sm">{m.title}</bdi>
                        <span className="text-muted-foreground text-xs">
                          <bdi>{m.source}</bdi> · <bdi>{m.why}</bdi>
                        </span>
                      </span>
                    </label>
                    <button type="button" aria-label={`${t(copy.openLink)}: ${m.title}`} title={m.url} onClick={() => void openUrl(m.url).catch((e) => setError(String(e)))} className="text-muted-foreground hover:text-foreground p-1 transition-colors duration-150">
                      <ExternalLink className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ))}
            <span>
              <Pill disabled={busy} onClick={() => void publish(c)}>
                {t(kept ? copy.approve : copy.approveNone)}
              </Pill>
            </span>
          </section>
        )
      })}
    </div>
  )
}
