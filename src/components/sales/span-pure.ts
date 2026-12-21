// sales — how long, in words, in both languages: "3 days", "يومين", "3 أيام". Shared by the Doors waiting time and the Queue's
// last progress. No DOM (node --test src/components/sales/span-pure.test.ts).

type Unit = "minute" | "hour" | "day"
/** Arabic forms: one, two, three to ten, eleven and more. */
const AR: Record<Unit, [string, string, string, string]> = {
  minute: ["دقيقة", "دقيقتين", "دقائق", "دقيقة"],
  hour: ["ساعة", "ساعتين", "ساعات", "ساعة"],
  day: ["يوم", "يومين", "أيام", "يومًا"],
}
const EN: Record<Unit, [string, string]> = { minute: ["minute", "minutes"], hour: ["hour", "hours"], day: ["day", "days"] }

/** `n` of a unit as a phrase: "1 day", "3 days"; Arabic "يوم", "يومين", "3 أيام", "12 يومًا". */
export function unitText(n: number, unit: Unit, ar: boolean): string {
  const k = Math.max(0, Math.floor(n))
  if (!ar) return `${k} ${EN[unit][k === 1 ? 0 : 1]}`
  const f = AR[unit]
  if (k === 1) return f[0]
  if (k === 2) return f[1]
  return `${k} ${k >= 3 && k <= 10 ? f[2] : f[3]}`
}

/** A wait in the biggest whole unit: under a minute, minutes, hours, days. */
export function waitText(minutes: number, ar: boolean): string {
  const m = Math.max(0, Math.floor(minutes))
  if (m < 1) return ar ? "أقل من دقيقة" : "under a minute"
  if (m < 60) return unitText(m, "minute", ar)
  if (m < 1440) return unitText(Math.floor(m / 60), "hour", ar)
  return unitText(Math.floor(m / 1440), "day", ar)
}

/** Whole days since the last progress: "today", "1 day ago", "3 days ago". */
export function agoText(days: number, ar: boolean): string {
  const d = Math.max(0, Math.floor(days))
  if (d === 0) return ar ? "اليوم" : "today"
  return ar ? `منذ ${unitText(d, "day", true)}` : `${unitText(d, "day", false)} ago`
}
