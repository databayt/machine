"use client"

// The department's workflows (quick actions, skills, home cards) as data; the Issues view picks the few that fit.
import * as React from "react"

import type { Locale } from "@/components/local/config"
import type { Department } from "../profile/types"
import { howStarter, promptHref, skillStarter } from "./config"
import type { Workflow } from "./workflow-card"


/** The department's quick actions, then its skills — deduped by name. */
export function workflowsFor({
  lang,
  dept,
  hidden,
}: {
  lang: Locale
  dept: Department | undefined
  hidden: string[]
}): Workflow[] {
  if (!dept) return []
  const isAr = lang === "ar"
  const category = (isAr ? dept.title_ar : null) ?? dept.title
  // The department's cards are the kun.databayt.org home cards it names (same icon, title and
  // description as the site); a tap asks Kun how to use that piece of the engine for this work.
  if (dept.cards.length > 0)
    return dept.cards.map((c) => {
      const ask = isAr
        ? `أرني كيف أستخدم «${c.title}» في عمل قسم ${category} اليوم، خطوة بخطوة.`
        : `Show me how to use ${c.title} for ${category} work today, step by step.`
      return {
        key: `card:${c.id}`,
        category,
        title: c.title,
        description: c.description,
        image: c.image,
        href: promptHref(lang, ask),
        howHref: `https://kun.databayt.org/${lang}${c.href}`,
      }
    })

  const seen = new Set<string>()
  const out: Workflow[] = []
  const add = (w: Workflow) => {
    const k = w.title.trim().toLowerCase()
    if (!k || seen.has(k)) return
    seen.add(k)
    out.push(w)
  }
  for (const q of dept.quick_actions) {
    const title = isAr ? q.label_ar : q.label_en
    add({ key: `qa:${q.prompt}`, category, title, description: (isAr ? q.description_ar : q.description_en) || title, href: promptHref(lang, q.prompt), howHref: promptHref(lang, howStarter(title, isAr)) })
  }
  for (const s of dept.skills) {
    if (hidden.includes(`skill:${s.name}`)) continue
    add({
      key: `skill:${s.name}`,
      category,
      title: s.title,
      description: s.description,
      href: promptHref(lang, skillStarter(s.title, isAr)),
      howHref: promptHref(lang, howStarter(s.name, isAr)),
    })
  }
  return out
}
