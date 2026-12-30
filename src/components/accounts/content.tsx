"use client"

// accounts — Settings → Accounts. `/accounts/` lists the entity's accounts by category, then what is not set up yet;
// `?item=<recipe>&for=<owner>` swaps in one plan. First run (no entity.json yet) shows a small form instead.
// Bare: no title, toolbar or tab row; the sidebar is the breadcrumb. Read in the client (static export).
import { useSearchParams } from "next/navigation"
import { useMemo } from "react"

import { tr } from "@/components/chat/config"
import { Muted } from "@/components/atom/state"
import type { Locale } from "@/components/local/config"
import { AppScreen } from "@/components/template/app-screen"

import { SigninAll } from "../signin/all"
import { copy } from "./config"
import { AccountDetail } from "./detail"
import { EntityForm } from "./form"
import { AccountList } from "./list"
import { AccountsSkeleton } from "./loading"
import { buildView } from "./pure"
import { useAccounts } from "./use-accounts"

export default function Accounts({ lang }: { lang: Locale }) {
  const isAr = lang === "ar"
  const t = tr(isAr)
  const params = useSearchParams()
  const item = params.get("item")
  const { inApp, entity, recipes, status, probing, error, reload, saved } = useAccounts()
  const view = useMemo(() => (recipes && status ? buildView(status.rows, status.unrecorded, recipes, entity?.brands) : null), [recipes, status, entity])

  return (
    <AppScreen lang={lang} title={t(copy.title)} className={item ? undefined : "max-w-3xl"} inApp={inApp} data={entity} error={error} loading={<AccountsSkeleton item={item !== null} />}>
      {(e) => {
        if (!e.complete) return <EntityForm initial={e} isAr={isAr} onSaved={(v) => { saved(v); void reload() }} />
        if (!view || !recipes || !status) return <AccountsSkeleton item={item !== null} />
        if (item === null)
          return (
            <div className="flex flex-col gap-6">
              <SigninAll lang={lang} onDone={reload} />
              <AccountList view={view} lang={lang} probing={probing} />
            </div>
          )
        const recipe = recipes.find((r) => r.id === item)
        return recipe ? (
          <AccountDetail recipe={recipe} asked={params.get("for")} brands={e.brands} status={status} lang={lang} onChange={() => void reload()} />
        ) : (
          <Muted>{t(copy.notFound)}</Muted>
        )
      }}
    </AppScreen>
  )
}
