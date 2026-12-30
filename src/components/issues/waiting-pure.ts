// issues — the words of the opened-issue queue. The rows come ready and in order from Rust.
import type { Copy } from "../chat/config.ts"
import type { WaitingIssue } from "../reports/types.ts"

export const POLL_MS = 15_000

export const waitingCopy = {
  title: { en: "Queue", ar: "قائمة الانتظار" },
  hint: { en: "An issue you open waits here until a free computer takes it.", ar: "كل مهمة تفتحها تنتظر هنا حتى يأخذها جهاز متاح." },
  failed: { en: "The queue could not be read.", ar: "تعذّرت قراءة قائمة الانتظار." },
} as const satisfies Record<string, Copy>

export function stateText(i: Pick<WaitingIssue, "state" | "minutes" | "machine">): Copy {
  if (i.state === "running") return { en: `Running on ${i.machine ?? "a computer"}`, ar: `يعمل على ${i.machine ?? "جهاز"}` }
  if (i.state === "asks") return { en: "Needs you", ar: "يحتاجك" }
  if (i.state === "done") return { en: "Done", ar: "انتهى" }
  if (i.minutes > 0) return { en: `Starts in ${i.minutes} min`, ar: `يبدأ بعد ${i.minutes} د` }
  return { en: "Waiting for a computer", ar: "ينتظر جهازاً" }
}

export const issueUrl = (i: Pick<WaitingIssue, "repo" | "number">): string => `https://github.com/databayt/${i.repo}/issues/${i.number}`
