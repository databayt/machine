// signin — "Sign in everything", the pure half: what is still signed out on this computer, in the order Kun does it.
// First what needs nobody (the chat seats, from the Keychain), then the pages a person may have to finish, then the
// accounts an agent repairs, and last what Kun cannot do, with the reason. (No React, no IPC, so node can test it.)
import { pickTarget, targetsOf } from "../accounts/pure.ts"
import type { AccountRow, BrandRef, RecipeRow } from "../accounts/types.ts"
import type { StepView } from "../setup/types.ts"
import { signinSeat } from "../setup/signin.ts"

type StepLite = Pick<StepView, "id" | "stage" | "status" | "detail" | "title" | "task">
type Copy = { en: string; ar: string }

export type Job =
  /** A chat seat: Kun fills the login from the Keychain. */
  | { kind: "seat"; key: string; name: Copy; step: string; seat: string }
  /** A sign-in page inside the app; `task` is the page kun's step names. */
  | { kind: "page"; key: string; name: Copy; step: string; task: string }
  /** An account whose keys are missing: the agent gets them back. */
  | { kind: "account"; key: string; name: Copy; recipe: string; target: string }
  /** Kun has no way in: the person opens Setup at the step. */
  | { kind: "hand"; key: string; name: Copy; step: string; stage: string; why: string }

/** The sign-in pages whose whole flow Kun runs: it starts the tool, opens its page and types its code. */
const PAGES = ["github-device", "claude-login", "codex-device", "hermes-login"]
const TURN = ["fail", "human"]

/** A step that says whether an account is signed in on this computer. */
export const isSignin = (id: string): boolean => /(^|\.)(login|auth|signin|eligible)$/.test(id)

/** The sign-in steps to check before planning, so an old answer never decides. */
export const signinSteps = (steps: readonly Pick<StepView, "id">[], removed: readonly string[]): string[] =>
  steps.map((s) => s.id).filter((id) => isSignin(id) && !removed.includes(id))

export function plan(steps: readonly StepLite[], removed: readonly string[], rows: readonly AccountRow[], recipes: readonly RecipeRow[], brands: BrandRef[]): Job[] {
  const seats: Job[] = []
  const pages: Job[] = []
  const hands: Job[] = []
  for (const s of steps) {
    if (!isSignin(s.id) || removed.includes(s.id)) continue
    const at = { key: s.id, name: s.title, step: s.id }
    const seat = signinSeat(s.id)
    if (seat) {
      if (TURN.includes(s.status) || s.status === "blocked") seats.push({ kind: "seat", ...at, seat })
    } else if (TURN.includes(s.status) && s.task && PAGES.includes(s.task)) pages.push({ kind: "page", ...at, task: s.task })
    else if (TURN.includes(s.status) || s.status === "blocked") hands.push({ kind: "hand", ...at, stage: s.stage, why: s.detail.split("\n")[0] })
  }
  const accounts: Job[] = []
  for (const r of rows) {
    const recipe = r.state === "missing" ? recipes.find((x) => x.id === r.recipe) : undefined
    if (!recipe) continue
    const brand = brands.find((b) => r.service === `${recipe.id}-${b.id}`)
    const target = pickTarget(brand ? `brand:${brand.id}` : null, targetsOf(recipe.owners, brands))
    const key = `account:${recipe.id}:${target}`
    if (target && !accounts.some((a) => a.key === key)) accounts.push({ kind: "account", key, name: { en: r.service, ar: r.service }, recipe: recipe.id, target })
  }
  return [...seats, ...pages, ...accounts, ...hands]
}

/** The last line an agent said: it stops at a person's step and names it there. */
export function lastLine(said: string): string {
  const line = said.split("\n").map((l) => l.replace(/[*`#]/g, "").trim()).filter(Boolean).at(-1) ?? ""
  return line.length > 200 ? `${line.slice(0, 197)}...` : line
}
