"use client"

// docs/model-panel — a model in the guide: its logo and name as it is set now. One that can be changed is a button that opens the app's own
// control (the one Settings draws) in a small panel, so a change here is the change there. The control is mounted only while the panel is
// open, so it always starts from what is stored.
import { ChevronDownIcon, Volume2Icon } from "lucide-react"
import Link from "next/link"
import { useEffect, useState } from "react"

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"
import { tr } from "@/components/chat/config"
import type { Locale } from "@/components/local/config"
import { cn } from "@/lib/utils"

import { Policies } from "../model/policies"
import { KUN, writeTarget, type TargetRow } from "../chat/target-pure"
import { useTargetRows } from "../chat/use-target-rows"
import { FrontRow } from "../front/row"
import { useReadAloud } from "../menu/use-read-aloud"
import { useInMachine } from "../shell/content"
import type { Text } from "./config"
import { MODELS, type Control, type ModelId } from "./models"
import { useModels } from "./use-models"

const copy = {
  none: { en: "No model", ar: "بلا نموذج" },
  change: { en: "Change", ar: "غيّر" },
  openApp: { en: "Open the Kun app to change this.", ar: "افتح تطبيق كُن لتغيير هذا." },
  more: { en: "Free routes and keys", ar: "المسارات المجانية والمفاتيح" },
  agents: { en: "Code agents", ar: "وكلاء البرمجة" },
  seats: { en: "Chat models", ar: "نماذج المحادثة" },
  kun: { en: "Kun", ar: "كُن" },
  loading: { en: "Loading…", ar: "جارٍ التحميل…" },
  aloud: { en: "Read every answer aloud", ar: "اقرأ كل إجابة بصوت عالٍ" },
} satisfies Record<string, Text>

function Logos({ id, size }: { id: ModelId; size: number }) {
  const { live } = useModels()
  const { logos } = MODELS[id].now(live)
  if (id === "aloud") return <Volume2Icon style={{ width: size, height: size }} strokeWidth={1.5} aria-hidden />
  return logos.map((src) => (
    <span key={src} className="flex shrink-0 items-center justify-center rounded-sm dark:bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element -- static export, no image optimizer */}
      <img src={src} alt="" className="object-contain" style={{ width: size, height: size }} />
    </span>
  ))
}

/** Who answers: Kun, the agents installed here, the chat sites. The same stored choice as the chat's "Send to". */
function Who({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const { live } = useModels()
  const rows = useTargetRows(true, t(copy.kun))
  if (!rows) return <p className="text-sm text-muted-foreground">{t(copy.loading)}</p>
  const row = (target: string, name: string) => (
    <label key={target} className="flex cursor-pointer items-center gap-3 py-1 text-sm">
      <input type="radio" name="docs-who" checked={live.target === target} onChange={() => writeTarget(target)} className="size-4 shrink-0 accent-foreground" />
      <bdi>{name}</bdi>
    </label>
  )
  const group = (g: TargetRow["group"], title: Text) => {
    const list = rows.filter((r) => r.group === g)
    return list.length > 0 && (
      <div>
        <p className="pb-1 text-xs text-muted-foreground">{t(title)}</p>
        {list.map((r) => row(r.target, r.name))}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      {row(KUN, t(copy.kun))}
      {group("agent", copy.agents)}
      {group("seat", copy.seats)}
    </div>
  )
}

function Aloud({ lang }: { lang: Locale }) {
  const t = tr(lang === "ar")
  const [on, set] = useReadAloud()
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      {t(copy.aloud)}
      <Switch checked={on} onCheckedChange={set} aria-label={t(copy.aloud)} />
    </div>
  )
}

export function Panel({ control, lang }: { control: Control; lang: Locale }) {
  const t = tr(lang === "ar")
  const inApp = useInMachine()
  const { refresh } = useModels()
  // The controls save on their own and tell nobody: while one is open the page reads the stored value again.
  useEffect(() => {
    const id = setInterval(refresh, 700)
    return () => {
      clearInterval(id)
      refresh()
    }
  }, [refresh])
  if (inApp === false) return <p className="text-sm text-muted-foreground">{t(copy.openApp)}</p>
  if (control === "front") return <FrontRow isAr={lang === "ar"} />
  if (control === "target") return <Who lang={lang} />
  if (control === "aloud") return <Aloud lang={lang} />
  return (
    <div className="flex flex-col gap-2">
      <Policies t={t} only={control === "policy" ? "model_policy" : "fallback"} />
      <Link href={`/${lang}/model/`} className="px-4 text-sm text-blue-600 underline underline-offset-4 dark:text-blue-400">
        {t(copy.more)}
      </Link>
    </div>
  )
}

/** The trigger is `children`; the panel sits above the full-screen strip (z 100). */
function Changeable({ id, lang, className, children }: { id: ModelId; lang: Locale; className?: string; children: React.ReactNode }) {
  const t = tr(lang === "ar")
  const m = MODELS[id]
  const [open, setOpen] = useState(false)
  if (!m.control) return <div className={className}>{children}</div>
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`${t(copy.change)}: ${t(m.name)}`} className={cn(className, "cursor-pointer")}>
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        dir={lang === "ar" ? "rtl" : "ltr"}
        collisionPadding={16}
        className={cn("max-h-(--radix-popover-content-available-height) overflow-y-auto rounded-2xl", m.control === "policy" || m.control === "fallback" ? "px-0 py-3" : "p-4")}
        style={{ zIndex: 120, width: m.control === "target" ? 240 : 380 }}
      >
        <Panel control={m.control} lang={lang} />
      </PopoverContent>
    </Popover>
  )
}

/** The model line of a flowchart card. */
export function ModelLine({ id, lang }: { id: ModelId | "none"; lang: Locale }) {
  const t = tr(lang === "ar")
  const { live } = useModels()
  if (id === "none") return <span className="text-xs text-muted-foreground/70">{t(copy.none)}</span>
  const m = MODELS[id]
  return (
    <Changeable id={id} lang={lang} className={cn("flex w-fit max-w-full items-center gap-1.5 text-start text-xs font-medium", m.control && "rounded-full border border-foreground/25 px-2.5 py-1")}>
      <Logos id={id} size={14} />
      <bdi className="truncate">{t(m.now(live).text)}</bdi>
      {m.control && <ChevronDownIcon className="size-3 shrink-0" aria-hidden />}
    </Changeable>
  )
}

/** Models as cards, in one column like the six doors: the logo, the name, when it works and what it is set to. */
export function ModelCards({ ids, lang }: { ids: ModelId[]; lang: Locale }) {
  const t = tr(lang === "ar")
  const { live } = useModels()
  return (
    <div className="flex max-h-full w-96 shrink-0 flex-col gap-2.5 overflow-y-auto">
      {ids.map((id) => {
        const m = MODELS[id]
        return (
          <Changeable key={id} id={id} lang={lang} className="flex min-w-0 shrink-0 items-center gap-3 rounded-2xl border border-foreground/15 px-4 py-3 text-start">
            <span className="flex size-10 shrink-0 flex-wrap items-center justify-center gap-0.5">
              <Logos id={id} size={m.now(live).logos.length > 1 ? 17 : 28} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate font-semibold">{t(m.name)}</span>
              <span className="truncate text-sm text-muted-foreground">{t(m.when)}</span>
              <bdi className="truncate text-sm">{t(m.now(live).text)}</bdi>
            </span>
            {m.control && <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
          </Changeable>
        )
      })}
    </div>
  )
}
