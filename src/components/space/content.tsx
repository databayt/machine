"use client"

// space — Settings → Who Kun works for: databayt, the person, or their company, and the words that make it theirs.
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"
import { tr } from "../chat/config"
import { OpenInMachine, useInMachine } from "../shell/content"
import { PageShell } from "../shell/page"
import { exportSpace, loadSpace, pickFolder, restartKun, saveSpace, useOwnSpace } from "./actions"
import { Areas, field } from "./areas"
import { copy, problems } from "./config"
import { SpaceSkeleton } from "./loading"
import { draft, pack, sameAreas, unpack, withKind } from "./pure"
import type { Space, SpaceKind } from "./types"

const WHO = ["databayt", "person", "company"] as const
type Who = (typeof WHO)[number]

export default function SpaceContent({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const inApp = useInMachine()
  const own = useOwnSpace()
  const file = useRef<HTMLInputElement>(null)
  /** What was written before, on or off; the form starts from it. */
  const [space, setSpace] = useState<Space | null>(null)
  /** What this run of the app started with. */
  const [stored, setStored] = useState<Space | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  const refuse = (e: unknown) => setNote({ ok: false, text: t(problems[String(e)] ?? problems.other) })

  useEffect(() => {
    if (!inApp) return
    loadSpace()
      .then((s) => {
        setSpace(s)
        setStored(s)
      }, refuse)
      .finally(() => setReady(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the app is known
  }, [inApp])

  if (inApp === false)
    return (
      <PageShell title={t(copy.title)}>
        <OpenInMachine lang={lang} />
      </PageShell>
    )
  if (!ready || own === null) return <SpaceSkeleton title={t(copy.title)} />

  const who: Who = space?.on ? space.kind : "databayt"
  const choose = (w: Who) => {
    setNote(null)
    if (w === "databayt") return setSpace((s) => s && { ...s, on: false })
    setSpace((s) => (s ? { ...withKind(s, w, isAr), on: true } : draft(w, isAr)))
  }
  const set = (next: Partial<Space>) => setSpace((s) => s && { ...s, ...next })
  const act = async (run: () => Promise<void>) => {
    setBusy(true)
    setNote(null)
    try {
      await run()
    } catch (e) {
      refuse(e)
    } finally {
      setBusy(false)
    }
  }

  // The rest of the app read the side and the list of areas when it started.
  const switching = own !== (who !== "databayt")
  const restarts = switching || (who !== "databayt" && !sameAreas(space, stored))
  const save = () =>
    act(async () => {
      // A damaged file with nothing written over it: an empty space, off.
      const kept = await saveSpace(space ?? { ...draft("person", isAr), on: false })
      if (restarts) return restartKun()
      setSpace(kept)
      setNote({ ok: true, text: t(copy.saved) })
    })
  const open = (f: File | undefined) =>
    f &&
    act(async () => {
      const got = f.size < 1_000_000 ? unpack(await f.text(), space) : null
      if (!got) throw "bad_file"
      setSpace(got)
      setNote({ ok: true, text: t(copy.imported) })
    })

  return (
    <PageShell title={t(copy.title)}>
      <div className="flex flex-col gap-3">
        <h1 className="font-medium">{t(copy.title)}</h1>
        <div role="radiogroup" aria-label={t(copy.title)} className="flex gap-1 rounded-full bg-background p-1">
          {WHO.map((w) => (
            <button
              key={w}
              type="button"
              role="radio"
              aria-checked={who === w}
              disabled={busy}
              onClick={() => choose(w)}
              className={cn("h-10 flex-1 rounded-full px-3 text-sm font-medium transition-colors", who === w ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
            >
              {t(copy[w])}
            </button>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{t(who === "databayt" ? copy.databaytNote : copy.ownNote)}</p>
      </div>

      {space && who !== "databayt" && <Words isAr={isAr} kind={who} space={space} set={set} onFolder={() => void act(async () => set({ folder: (await pickFolder()) ?? space.folder }))} />}

      <div className="flex flex-wrap items-center gap-3">
        {(switching || who !== "databayt") && (
          <Button type="button" disabled={busy} className="h-12 rounded-full px-6 text-base" onClick={() => void save()}>
            {t(restarts ? copy.saveRestart : copy.save)}
          </Button>
        )}
        {note && (
          <p role="status" className={cn("text-sm", note.ok ? "text-muted-foreground" : "text-destructive")}>
            {note.text}
          </p>
        )}
      </div>

      {space && who !== "databayt" && (
        <div className="flex flex-col gap-3 border-t border-foreground/10 pt-6">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy} className="rounded-full" onClick={() => void act(async () => void ((await exportSpace(pack(space))) && setNote({ ok: true, text: t(copy.exported) })))}>
              {t(copy.export)}
            </Button>
            <Button type="button" variant="outline" disabled={busy} className="rounded-full" onClick={() => file.current?.click()}>
              {t(copy.import)}
            </Button>
          </div>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              void open(e.target.files?.[0])
              e.target.value = ""
            }}
          />
          <p className="text-sm text-muted-foreground">{t(copy.shareNote)}</p>
        </div>
      )}
    </PageShell>
  )
}

/** The form itself: who they are, how to work, the folder, the areas. */
function Words({ isAr, kind, space, set, onFolder }: { isAr: boolean; kind: SpaceKind; space: Space; set: (next: Partial<Space>) => void; onFolder: () => void }) {
  const t = tr(isAr)
  const person = kind === "person"
  return (
    <>
      <section className="flex flex-col gap-5 rounded-2xl bg-background p-5">
        <div className="space-y-2">
          <Label htmlFor="space-name">{t(person ? copy.personName : copy.companyName)}</Label>
          <Input id="space-name" dir="auto" className={cn(field, "h-12")} maxLength={80} value={space.name} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="space-about">{t(person ? copy.personAbout : copy.companyAbout)}</Label>
          <Textarea id="space-about" dir="auto" className={field} maxLength={4000} placeholder={t(person ? copy.personAboutHint : copy.companyAboutHint)} value={space.about} onChange={(e) => set({ about: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="space-rules">{t(copy.rules)}</Label>
          <Textarea id="space-rules" dir="auto" className={field} maxLength={4000} placeholder={t(copy.rulesHint)} value={space.rules} onChange={(e) => set({ rules: e.target.value })} />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t(copy.folder)}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" className="rounded-full" onClick={onFolder}>
              {t(copy.choose)}
            </Button>
            {space.folder && (
              <Button type="button" variant="ghost" className="rounded-full" onClick={() => set({ folder: "" })}>
                {t(copy.clear)}
              </Button>
            )}
            <span dir={space.folder ? "ltr" : undefined} className="min-w-0 break-all text-sm text-muted-foreground">
              {space.folder || t(copy.folderHint)}
            </span>
          </div>
        </div>
      </section>
      <Areas isAr={isAr} areas={space.areas} onChange={(areas) => set({ areas })} />
    </>
  )
}
