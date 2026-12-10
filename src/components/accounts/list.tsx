"use client"

// accounts — the list: the entity's accounts by category, each a dot, a name and what it lacks; then the catalog of what is
// not set up yet. A tap swaps in the plan (`?item=`). No title, toolbar or tab row: the sidebar is the breadcrumb.
import Link from "next/link"

import { tr } from "@/components/chat/config"
import { Muted } from "@/components/atom/state"
import { StatusDot } from "@/components/atom/status"
import type { Locale } from "@/components/local/config"

import { copy } from "./config"
import { categoryLabel, itemHref, type Entry, type Group, type View, toneOf } from "./pure"
import type { RecipeRow } from "./types"

const ROW = "flex min-w-0 items-start gap-3 py-2 no-underline outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"

function Heading({ children }: { children: string }) {
  return <h2 className="text-muted-foreground mb-1 text-xs font-medium">{children}</h2>
}

export function AccountList({ view, lang, probing }: { view: View; lang: Locale; probing: boolean }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  return (
    <div className="flex flex-col gap-6">
      {view.accounts.length === 0 && <Muted>{t(copy.none)}</Muted>}
      {view.accounts.map((g) => (
        <Section key={g.category} group={g} isAr={isAr}>
          {g.items.map((e) => (
            <AccountRowView key={e.key} entry={e} lang={lang} isAr={isAr} />
          ))}
        </Section>
      ))}
      {probing && <Muted className="text-xs">{t(copy.checking)}</Muted>}
      {view.catalog.length > 0 && (
        <div className="flex flex-col gap-6">
          <h2 className="text-sm font-medium">{t(copy.notSetUp)}</h2>
          {view.catalog.map((g) => (
            <Section key={g.category} group={g} isAr={isAr}>
              {g.items.map((r) => (
                <CatalogRow key={r.id} recipe={r} lang={lang} isAr={isAr} />
              ))}
            </Section>
          ))}
        </div>
      )}
    </div>
  )
}

function Section<T>({ group, isAr, children }: { group: Group<T>; isAr: boolean; children: React.ReactNode }) {
  const label = categoryLabel(group.category, isAr)
  return (
    <section aria-label={label} className="flex flex-col">
      <Heading>{label}</Heading>
      <ul className="flex flex-col">{children}</ul>
    </section>
  )
}

function AccountRowView({ entry, lang, isAr }: { entry: Entry; lang: Locale; isAr: boolean }) {
  const t = tr(isAr)
  const word = copy[entry.state as keyof typeof copy] ?? copy.unknown
  const detail = [
    entry.state !== "ok" && "en" in word ? t(word) : null,
    entry.keysTotal > 0 && entry.state !== "ok" ? `${entry.keysPresent}/${entry.keysTotal} ${t(copy.keys)}` : null,
    entry.renewAt ? `${t(copy.renews)} ${entry.renewAt}` : null,
    entry.sub,
  ].filter(Boolean)
  const body = (
    <>
      <span className="mt-2">
        <StatusDot tone={toneOf(entry.state)} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span dir="ltr" className="truncate text-start">
          {entry.label}
        </span>
        {detail.length > 0 && <span className="text-muted-foreground truncate text-xs">{detail.join(" · ")}</span>}
      </span>
    </>
  )
  return <li>{entry.recipe ? <Link href={itemHref(lang, entry.recipe, entry.target)} className={ROW}>{body}</Link> : <div className={ROW}>{body}</div>}</li>
}

function CatalogRow({ recipe, lang, isAr }: { recipe: RecipeRow; lang: Locale; isAr: boolean }) {
  const t = tr(isAr)
  const cost = copy[recipe.cost as keyof typeof copy]
  return (
    <li>
      <Link href={itemHref(lang, recipe.id)} className={ROW}>
        <span className="mt-2">
          <StatusDot tone="gray" />
        </span>
        <span className="flex min-w-0 flex-1 items-baseline gap-2">
          <span className="truncate text-start">{recipe.title}</span>
          {cost && "en" in cost && <span className="text-muted-foreground shrink-0 text-xs">{t(cost)}</span>}
        </span>
      </Link>
    </li>
  )
}
