"use client"

// space — the areas of the form: a name, what Kun should do there, and the ready requests.
import { PlusIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { tr } from "../chat/config"
import { copy } from "./config"
import { MAX_AREAS } from "./pure"
import type { Area } from "./types"

export const field = "rounded-2xl bg-muted px-4 py-3 text-base shadow-none md:text-base"

export function Areas({ isAr, areas, onChange }: { isAr: boolean; areas: Area[]; onChange: (areas: Area[]) => void }) {
  const t = tr(isAr)
  const set = (i: number, next: Partial<Area>) => onChange(areas.map((a, n) => (n === i ? { ...a, ...next } : a)))
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="font-medium">{t(copy.areas)}</h2>
        <p className="text-sm text-muted-foreground">{t(copy.areasHint)}</p>
      </div>
      {areas.map((a, i) => (
        <div key={i} className="flex flex-col gap-4 rounded-2xl bg-background p-5">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1 space-y-2">
              <Label htmlFor={`area-${i}`}>{t(copy.areaName)}</Label>
              <Input id={`area-${i}`} dir="auto" className={`${field} h-12`} maxLength={80} value={a.name} onChange={(e) => set(i, { name: e.target.value })} />
            </div>
            <Button type="button" variant="ghost" size="icon" className="mb-1.5 rounded-full" aria-label={t(copy.removeArea)} title={t(copy.removeArea)} onClick={() => onChange(areas.filter((_, n) => n !== i))}>
              <XIcon aria-hidden />
            </Button>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`area-about-${i}`}>{t(copy.areaAbout)}</Label>
            <Textarea id={`area-about-${i}`} dir="auto" className={field} maxLength={4000} value={a.about} onChange={(e) => set(i, { about: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`area-starters-${i}`}>{t(copy.starters)}</Label>
            <Textarea id={`area-starters-${i}`} dir="auto" className={field} value={a.starters.join("\n")} onChange={(e) => set(i, { starters: e.target.value.split("\n") })} />
          </div>
        </div>
      ))}
      {areas.length < MAX_AREAS && (
        <Button type="button" variant="ghost" className="self-start rounded-full" onClick={() => onChange([...areas, { id: "", name: "", about: "", starters: [] }])}>
          <PlusIcon aria-hidden />
          {t(copy.addArea)}
        </Button>
      )}
    </section>
  )
}
