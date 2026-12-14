// delivery — formatting only (no React, no IPC), so node can test it. Sorting and "red for how long" are Rust's.

const DASH = "—"
const finite = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n)

/** 0..1 as "95%", one decimal at most ("87.7%"), the same rounding as kun's Delivery page; "—" when unknown. */
export function percent(rate: number | null | undefined): string {
  if (!finite(rate)) return DASH
  return `${Math.round(Math.max(0, rate) * 1000) / 10}%`
}

/** Minutes as "45 min" under an hour, else as hours or days; "—" when unknown. */
export function minutes(m: number | null | undefined, isAr: boolean): string {
  if (!finite(m)) return DASH
  if (m < 60) return `${Math.max(0, Math.round(m))} ${isAr ? "د" : "min"}`
  return hours(m / 60, isAr)
}

/** Minutes under an hour, whole hours under two days ("42 h"), then days with one decimal ("19.2 d"): kun's page uses the same steps. */
export function hours(h: number | null | undefined, isAr: boolean): string {
  if (!finite(h)) return DASH
  if (h < 1) return minutes(Math.max(0, h) * 60, isAr)
  if (h < 48) return `${Math.round(h)} ${isAr ? "س" : "h"}`
  return `${Math.round((h / 24) * 10) / 10} ${isAr ? "يوم" : "d"}`
}

/** A plain count or median, rounded; "—" when unknown. */
export function count(n: number | null | undefined): string {
  return finite(n) ? String(Math.round(n)) : DASH
}

/** One decimal at most: 4.7, 5. */
export function perWeek(n: number): string {
  return finite(n) ? String(Math.round(n * 10) / 10) : DASH
}

/** The tier mix as the non-empty tiers, in a fixed order. */
export function tierMix(t: { ship: number; show: number; ask: number; none: number }): { key: "ship" | "show" | "ask" | "none"; n: number }[] {
  return (["ship", "show", "ask", "none"] as const).map((key) => ({ key, n: t[key] })).filter((x) => x.n > 0)
}

/** "main is red in hogwarts, for 3 h" (the Needs row); without a known duration, no "for". */
export function redSentence(repo: string, redForHours: number | null | undefined, isAr: boolean): string {
  const how = finite(redForHours) ? hours(redForHours, isAr) : ""
  if (isAr) return `الفرع الرئيسي أحمر في ${repo}${how ? `، منذ ${how}` : ""}`
  return `main is red in ${repo}${how ? `, for ${how}` : ""}`
}
