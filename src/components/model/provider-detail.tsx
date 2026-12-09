"use client"

// model — one provider's own screen: its numbers, its note, and the actions its kind allows (save a key, test, sign up).
import { Loader2 } from "lucide-react"
import { useState } from "react"

import { cn } from "@/lib/utils"
import type { Locale } from "@/components/local/config"

import { providersOpen, providersSave, providersTest } from "./actions"
import { providersCopy as c } from "./config"
import { BackButton, field, pill, Tier, dot, word, type T } from "./provider-parts"
import { dollars, figures, fillNode } from "./providers-format"
import type { ProviderRow, ProvidersView, TestResult } from "./types"

/** One provider's own screen: its numbers, its note, and the actions its kind allows. */
export function Detail({
  row,
  lang,
  t,
  onBack,
  onView,
}: {
  row: ProviderRow
  lang: Locale
  t: T
  onBack: () => void
  onView: (v: ProvidersView) => void
}) {
  const [key, setKey] = useState("")
  const [account, setAccount] = useState("")
  const [busy, setBusy] = useState<"save" | "test" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<TestResult | null>(null)

  async function save() {
    // The key leaves the field the moment it is sent; it is never held or shown again.
    const k = key
    const a = account
    setKey("")
    setAccount("")
    setBusy("save")
    setError(null)
    setResult(null)
    try {
      onView(await providersSave(row.id, k, a))
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(null)
    }
  }

  async function test() {
    setBusy("test")
    setError(null)
    setResult(null)
    try {
      setResult(await providersTest(row.id))
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(null)
    }
  }

  async function openSignup() {
    setError(null)
    try {
      await providersOpen(row.id)
    } catch (e) {
      setError(String(e))
    }
  }

  const lines = figures(row, t, lang)
  const cost = dollars(row.cost_usd_today, lang)
  const dead = row.dead ?? []
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <BackButton t={t} onClick={onBack} />
      <div className="bg-background flex min-w-0 flex-col gap-3 rounded-2xl p-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-semibold">
            <bdi>{row.name}</bdi>
          </span>
          <Tier row={row} t={t} />
        </div>
        <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
          <span className={cn("size-1.5 shrink-0 rounded-full", dot(row.status))} aria-hidden />
          {word(c.status, row.status, t)}
        </span>
        {(lines.length > 0 || cost || dead.length > 0) && (
          <ul className="text-muted-foreground flex flex-col gap-0.5 text-sm">
            {lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
            {cost && <li>{fillNode(t(c.costToday), { n: cost })}</li>}
            {dead.length > 0 && <li>{fillNode(t(c.dead), { ids: dead.join(", ") })}</li>}
          </ul>
        )}
        {row.note && <p className="text-muted-foreground text-sm">{row.note}</p>}

        {row.mode === "paid" && (
          <p className="text-sm">
            {t(c.paidNote)}
            {row.decide && <span className="text-muted-foreground block text-xs">{row.decide}</span>}
          </p>
        )}
        {row.mode === "plan" && <p className="text-sm">{t(c.planNote)}</p>}

        {row.mode === "pool" && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              dir="ltr"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={row.key_set ? t(c.keyReplace) : t(c.keyPlaceholder)}
              aria-label={t(c.keyPlaceholder)}
              className={field}
            />
            {row.needs_account && (
              <input
                type="text"
                autoComplete="off"
                spellCheck={false}
                dir="ltr"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                placeholder={t(c.accountPlaceholder)}
                aria-label={t(c.accountPlaceholder)}
                className={field}
              />
            )}
            <button type="submit" disabled={!key.trim() || busy !== null} className={cn(pill, "bg-foreground text-background hover:bg-foreground/90 self-start")}>
              {busy === "save" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : t(c.save)}
            </button>
          </form>
        )}

        {error && <p className="text-destructive text-sm">{error}</p>}
        {result && (
          <p className={cn("text-sm", result.ok ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
            {result.ok ? t(c.testOk) : t(c.testFail)}
            {result.latency_ms != null && <span> · {Math.round(result.latency_ms)} ms</span>}
            {result.message && <span> · {result.message}</span>}
          </p>
        )}

        {(row.mode === "pool" || row.mode === "direct") && (
          <div className="flex flex-wrap items-center gap-2">
            {row.signup && (
              <button type="button" onClick={() => void openSignup()} className={cn(pill, "bg-muted hover:bg-muted/70")}>
                {row.mode === "pool" ? t(c.getKey) : t(c.signUp)}
              </button>
            )}
            {row.can_test && (
              <button type="button" onClick={() => void test()} disabled={busy !== null} className={cn(pill, "bg-muted hover:bg-muted/70")}>
                {busy === "test" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : t(c.test)}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
