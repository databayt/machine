// chat — the repository menu's pure side (node --test src/components/chat/repos.test.ts).
import type { Copy } from "./config.ts"
import type { RepoEntry } from "./types.ts"

/** What the menu shows for a repo: its word when the registry has one, else its name. */
export const repoLabel = (e: RepoEntry): string => e.word || e.name

/** The saved repo when it is still on the menu, else the first entry (hogwarts leads), else none. */
export function pickRepo(saved: string | undefined, entries: readonly RepoEntry[]): string {
  if (saved && entries.some((e) => e.name === saved)) return saved
  return entries[0]?.name ?? ""
}

interface Dept {
  name: string
  home: string | null
}

/** Every department a person may pick: the company's, then the one the chosen repo brings (Studio while `sajiyah` is chosen). */
export const departmentsFor = <D extends Dept>(p: { departments: D[]; repo_departments: D[] } | null, repo: string): D[] =>
  p ? [...p.departments, ...p.repo_departments.filter((d) => d.home === repo)] : []

/** The department by name, the company's or one a repo brings. */
export const departmentNamed = <D extends Dept>(p: { departments: D[]; repo_departments: D[] } | null, name: string): D | undefined =>
  p ? [...p.departments, ...p.repo_departments].find((d) => d.name === name) : undefined

/** The repo in play: the one that brings the department, else the one remembered for it. */
export const repoFor = (home: string | null | undefined, saved: string | undefined, entries: readonly RepoEntry[]): string =>
  home && entries.some((e) => e.name === home) ? home : pickRepo(saved, entries)

/** The entries other than `current` that match a search (by name or word, case-insensitive). */
export function filterRepos(entries: readonly RepoEntry[], current: string, query: string): RepoEntry[] {
  const q = query.trim().toLowerCase()
  return entries.filter(
    (e) => e.name !== current && (!q || e.name.toLowerCase().includes(q) || (e.word ?? "").toLowerCase().includes(q)),
  )
}

/** GitHub answers "not found" for a private repo the person cannot open, and git asks for a name it is never given. */
const NO_ACCESS = /repository .*not found|could not read username|terminal prompts disabled|authentication failed|error: 403|permission denied/i

/** Why picking a repo that is not here failed, in one sentence: no access on GitHub, or the clone itself. */
export function cloneWhy(error: unknown): Copy {
  const text = error && typeof error === "object" && "message" in error ? String(error.message) : String(error)
  return NO_ACCESS.test(text)
    ? { en: "You do not have access to this repository on GitHub. Ask Abdout.", ar: "ليس لديك إذن لفتح هذا المستودع على GitHub. اطلبه من عبدوت." }
    : { en: "The repository could not be downloaded. Check the connection and pick it again.", ar: "تعذّر تنزيل المستودع. تحقق من الاتصال ثم اختره مرة أخرى." }
}
