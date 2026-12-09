"use client"

// support — the pieces a case is drawn with: its title, the door it came through, what was read of it and the verdict.
import { useEffect, useState } from "react"
import { Image as ImageIcon, Mic, Paperclip, Video } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import type { Locale } from "@/components/local/config"

import { readFormula, readReading } from "./actions"
import { copy } from "./config"
import { Card, Muted, type T } from "./parts"
import { doorLabel, mediaSummary, planLine, verdictLabel, type MediaKind } from "./view"
import type { Case } from "./types"

export const href = (lang: Locale, view: string, id: string) => `/${lang}/support/?view=${view}&item=${encodeURIComponent(id)}`

/** One line a case is known by: its title, in the direction its own text reads. */
export const Title = ({ c }: { c: Case }) => <span dir="auto">{c.title || c.id}</span>

/** The door a case came through as a small badge, and who sent it as muted text beside it; nothing for an old row. */
export const Door = ({ c, lang }: { c: Case; lang: Locale }) => {
  const label = doorLabel(lang === "ar" ? "ar" : "en", c.door)
  if (!label && !c.senderRole) return null
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
      {label && <Badge variant="secondary">{label}</Badge>}
      {c.senderRole && (
        <span dir="auto" className="text-muted-foreground text-xs">
          {c.senderRole}
        </span>
      )}
    </span>
  )
}

const MEDIA_ICON: Record<MediaKind, typeof Mic> = { audio: Mic, video: Video, image: ImageIcon, file: Paperclip }

/** What came with a case ("mic 2 · image 1"), what the Mac read from it, or that it is still reading / was held back. */
export const Reading = ({ c, t }: { c: Case; t: T }) => {
  const kinds = mediaSummary(c.media)
  const [text, setText] = useState<string | null>(null)
  const readable = kinds.length > 0 && !!c.readAt && !c.readBlocked
  useEffect(() => {
    setText(null)
    if (!readable) return
    let live = true
    void readReading(c.id).then((s) => live && setText(s))
    return () => {
      live = false
    }
  }, [c.id, c.readAt, readable])
  if (kinds.length === 0) return null
  return (
    <>
      <span className="text-muted-foreground inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {kinds.map(({ kind, n }) => {
          const Icon = MEDIA_ICON[kind]
          return (
            <span key={kind} className="inline-flex items-center gap-1">
              <Icon aria-hidden className="size-3.5" />
              <span className="tabular-nums">{n}</span>
            </span>
          )
        })}
      </span>
      {c.readBlocked ? (
        <span className="text-destructive text-xs">{t(copy.readBlocked)}</span>
      ) : !c.readAt ? (
        <Muted className="text-xs">{t(copy.reading)}</Muted>
      ) : text ? (
        <Card>
          <p dir="auto" className="text-muted-foreground max-h-72 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed">
            {text}
          </p>
        </Card>
      ) : null}
    </>
  )
}

/** The classifier's verdict as a chip, its English formula (closed until opened, never fetched when held back), and the plan waiting. */
export const Verdict = ({ c, lang, t }: { c: Case; lang: Locale; t: T }) => {
  const label = verdictLabel(lang === "ar" ? "ar" : "en", c.kind)
  const [text, setText] = useState<string | null>(null)
  const readable = !!label && !c.formulaBlocked
  useEffect(() => {
    setText(null)
    if (!readable) return
    let live = true
    void readFormula(c.id).then((s) => live && setText(s))
    return () => {
      live = false
    }
  }, [c.id, c.kind, readable])
  if (!label && !c.planId) return null
  return (
    <>
      {label && (
        <span className="inline-flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary">{label}</Badge>
        </span>
      )}
      {c.formulaBlocked ? (
        <span className="text-destructive text-xs">{t(copy.formulaBlocked)}</span>
      ) : text ? (
        <Collapsible>
          <CollapsibleTrigger className="text-muted-foreground hover:text-foreground text-xs transition-colors">{t(copy.formula)}</CollapsibleTrigger>
          <CollapsibleContent>
            <Card>
              <p dir="ltr" className="text-muted-foreground max-h-72 overflow-y-auto whitespace-pre-wrap text-start text-sm leading-relaxed">
                {text}
              </p>
            </Card>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
      {c.planId && (
        <Muted className="text-xs">{planLine(lang === "ar" ? "ar" : "en", c.planId)}</Muted>
      )}
    </>
  )
}
