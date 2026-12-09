import type { ReactNode } from "react"

import type { Locale } from "@/components/local/config"

import type { Copy } from "../chat/config"
import { providersCopy as c } from "./config"
import type { ProviderRow } from "./types"

type T = (c: Copy) => string

export function fill(text: string, values: Record<string, string>): string {
  return Object.entries(values).reduce((out, [k, v]) => out.replace(`{${k}}`, v), text)
}

/** Fills `{name}` slots with nodes; Latin digits and ids inside Arabic text sit in `<bdi>`. */
export function fillNode(text: string, values: Record<string, string>): ReactNode[] {
  return text.split(/(\{\w+\})/).map((part, i) => {
    const v = values[part.slice(1, -1)]
    return v !== undefined && part.startsWith("{") ? <bdi key={i}>{v}</bdi> : part
  })
}

/** An estimate in dollars; `null` unless it is above zero (a cost of nothing is not worth a line). */
export function dollars(v: number | null | undefined, lang: Locale): string | null {
  if (v == null || !Number.isFinite(v) || v <= 0) return null
  const digits = v < 0.01 ? 4 : 2
  return new Intl.NumberFormat(lang === "ar" ? "ar-u-nu-latn" : "en", { style: "currency", currency: "USD", maximumFractionDigits: digits }).format(v)
}

/** A reset time that is an ISO string or epoch seconds, in the person's language; "" when unreadable. */
function when(raw: string, lang: Locale): string {
  const ms = /^\d+$/.test(raw) ? Number(raw) * (raw.length > 11 ? 1 : 1000) : Date.parse(raw)
  if (!Number.isFinite(ms)) return ""
  return new Date(ms).toLocaleString(lang === "ar" ? "ar" : "en", { dateStyle: "medium", timeStyle: "short" })
}

/** The one line of numbers under a row: requests, success rate, quota. */
export function figures(r: ProviderRow, t: T, lang: Locale): string[] {
  const nf = new Intl.NumberFormat(lang === "ar" ? "ar" : "en", { maximumFractionDigits: 1 })
  const n = (v: number) => nf.format(v)
  const out: string[] = []
  if (r.requests != null) out.push(fill(t(c.requests), { n: n(r.requests) }))
  if (r.success_pct != null) out.push(fill(t(c.success), { n: n(r.success_pct) }))
  if (r.avg_ms != null) out.push(fill(t(c.avg), { n: n(Math.round(r.avg_ms)) }))
  const q = r.quota
  if (q) {
    const unit = q.unit ? ` ${q.unit}` : ""
    if (q.remaining != null) out.push(fill(t(c.left), { n: `${n(q.remaining)}${unit}` }))
    else if (q.used != null && q.limit != null) out.push(fill(t(c.used), { used: n(q.used), limit: `${n(q.limit)}${unit}` }))
    const at = q.resets_at ? when(q.resets_at, lang) : ""
    if (at) out.push(fill(t(c.resets), { when: at }))
  }
  return out
}
