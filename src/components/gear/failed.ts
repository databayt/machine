// gear/failed — why a department's menu did not load, in words a person can act on. The raw reason comes from Rust
// (`pack/health.rs` runs the script); a known one gets a plain sentence, and the raw text stays as the detail.
import type { L } from "./read.ts"

export interface Failure {
  title: L
  /** What to do about it; null when Retry is all there is. */
  hint: L | null
  /** The raw reason, for whoever helps. */
  detail: string
}

/** The Node the engine asks for (kun's readiness step). */
const NODE_WANTED = 24

const INSTALL: L = { en: `Install Node.js ${NODE_WANTED} or newer, then retry.`, ar: `ثبّت Node.js بالإصدار ${NODE_WANTED} أو أحدث، ثم أعد المحاولة.` }

/** The major version in a reason that names its Node (`(Node.js v20.20.2)`), else null. */
export function nodeMajor(reason: string): number | null {
  const m = /Node\.js v(\d+)\./.exec(reason)
  return m ? Number(m[1]) : null
}

export function failureOf(reason: string): Failure {
  const detail = reason.trim()
  const major = nodeMajor(detail)
  if (detail.includes("node was not found")) return { title: { en: "Node.js is not installed on this computer.", ar: "Node.js غير مثبّت على هذا الجهاز." }, hint: INSTALL, detail }
  if (major !== null && major < NODE_WANTED) return { title: { en: `Node.js ${major} on this computer is too old for this menu.`, ar: `إصدار Node.js ${major} على هذا الجهاز أقدم مما تحتاجه هذه القائمة.` }, hint: INSTALL, detail }
  if (detail.includes("script not found")) return { title: { en: "Kun's files are missing on this computer.", ar: "ملفات كُن غير موجودة على هذا الجهاز." }, hint: { en: "Finish the setup in Settings, then retry.", ar: "أكمل الإعداد من الإعدادات، ثم أعد المحاولة." }, detail }
  if (detail.includes("timed out")) return { title: { en: "This menu took too long to load.", ar: "استغرق تحميل هذه القائمة وقتًا طويلًا." }, hint: null, detail }
  return { title: { en: "This menu could not load.", ar: "تعذّر تحميل هذه القائمة." }, hint: null, detail }
}
