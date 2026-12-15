"use client"

// support — the Reports board as a page: the stage and the open report live in the address (`?view=reports&stage=held&item=<ref>`),
// so a link lands on them. `?view=accepted` and `?view=fixing` (the older views) open the board on Investigating and Fixing.
import { usePathname, useRouter, useSearchParams } from "next/navigation"

import type { Locale } from "@/components/local/config"

import { ReportBoard } from "./board"
import { addressOf, stageOfView } from "./board-pure"

export function BoardPage({ lang }: { lang: Locale }) {
  const params = useSearchParams()
  const router = useRouter()
  const path = usePathname()
  const view = params.get("view")
  const stage = params.get("stage") ?? (view === "reports" ? null : stageOfView(view))
  return <ReportBoard lang={lang} nav={{ stage, item: params.get("item"), go: (next) => router.replace(`${path}?${addressOf(params.toString(), next)}`) }} />
}
