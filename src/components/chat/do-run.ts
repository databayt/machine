// chat — what a tap on an action row does. One function for the rows under a reply and the newcomer's home rows: each
// action calls the TS wrapper the Setup, Health and Engine screens already use, and says what happened in one line. A
// failure is returned, never swallowed. Nothing here runs without a tap.
import type { DoAction } from "./types"
import { engineUpdate } from "../engine/actions"
import { readinessDoctor, readinessFix, readinessRun, readinessState, healWithAgent } from "../setup/actions"
import { updateCheck, updateInstall, updateRestart } from "../health/actions"
import { doHref } from "./do-pure"

export interface DoOutcome {
  ok: boolean
  /** One line for the person: what happened, or why it did not. */
  message: string
}

export interface DoDeps {
  lang: string
  isAr: boolean
  push: (href: string) => void
}

const fail = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 300)

/** Runs one action the person tapped. Never throws. */
export async function runDo(a: DoAction, d: DoDeps): Promise<DoOutcome> {
  const w = (en: string, ar: string) => (d.isAr ? ar : en)
  try {
    switch (a.kind) {
      case "open":
        d.push(doHref(d.lang, a.route))
        return { ok: true, message: w("Opened.", "تم الفتح.") }
      case "fix": {
        const r = await readinessFix(a.id)
        // A step that needs the Terminal tab or a person comes back with its line: Setup walks them through it.
        if (r.command) d.push(doHref(d.lang, "setup"))
        return { ok: r.ok, message: r.message?.trim() || (r.ok ? w("Fixed.", "تم الإصلاح.") : w("Could not fix it.", "تعذر الإصلاح.")) }
      }
      case "run": {
        const r = await readinessRun("complete")
        if (r.cancelled) return { ok: false, message: w("Stopped.", "تم الإيقاف.") }
        const left = r.failing.length + r.human.length
        return { ok: left === 0, message: left === 0 ? w("Everything is ready.", "كل شيء جاهز.") : w(`${left} step${left === 1 ? "" : "s"} still need you (${r.percent}% ready).`, `بقيت ${left} من الخطوات تحتاجك (${r.percent}% جاهز).`) }
      }
      case "heal": {
        const view = await readinessState()
        const ids = view?.failing ?? []
        if (ids.length === 0) return { ok: true, message: w("Nothing is failing.", "لا شيء فاشل.") }
        await healWithAgent(ids)
        return { ok: true, message: w("The agent finished its pass.", "أنهى الوكيل جولته.") }
      }
      case "update-app": {
        const info = await updateCheck()
        if (!info) return { ok: true, message: w("The app is up to date.", "التطبيق محدّث.") }
        await (info.staged ? updateRestart() : updateInstall())
        return { ok: true, message: w(`Updating to ${info.version}.`, `جارٍ التحديث إلى ${info.version}.`) }
      }
      case "update-engine": {
        const r = await engineUpdate()
        if (!r) return { ok: false, message: w("Updating the engine needs the Kun app.", "تحديث المحرك يحتاج تطبيق كن.") }
        return { ok: r.ok, message: r.up_to_date ? w("The engine is up to date.", "المحرك محدّث.") : r.ok ? w("The engine is updated.", "تم تحديث المحرك.") : r.output.trim().slice(0, 300) || w("The update failed.", "فشل التحديث.") }
      }
      case "doctor": {
        const g = await readinessDoctor()
        return { ok: g.level !== "red", message: w(`The check says ${g.level}.`, `نتيجة الفحص: ${g.level}.`) }
      }
    }
  } catch (e) {
    return { ok: false, message: fail(e) }
  }
}
