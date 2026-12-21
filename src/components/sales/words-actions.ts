// sales — the TS face of the three new tabs (Going out, New today, Messages). IPC to the local Rust plugin, which asks kun. A read rejects
// with the reason so the view can say it; outside the app every call rejects too.
import { invoke, isTauri } from "@tauri-apps/api/core"

import { listOf } from "./words-pure.ts"
import type { FunnelBrand, NewToday, Opener, OutToday, Suggestion, SuggestTarget } from "./types"

const call = <R>(cmd: string, args?: Record<string, unknown>): Promise<R> => (isTauri() ? invoke<R>(`plugin:sales|${cmd}`, args) : Promise.reject(new Error("not in the machine app")))

/** What goes out today; null when the state kun holds has no such part yet (an older push). */
export const salesOut = (): Promise<OutToday | null> => call<OutToday | null>("sales_out")

/** The leads created in the last `days` days (1, 7 or 14), per brand. */
export const salesNew = (days: number): Promise<NewToday> => call<NewToday>("sales_new", { days })

/** Suggestions, newest first. */
export const salesSuggestions = async (): Promise<Suggestion[]> => listOf<Suggestion>(await call<unknown>("sales_suggestions"), "suggestions")

/** Sends one suggested change; it changes nothing that is sent until the owner accepts it. */
export const salesSuggest = (target: SuggestTarget, before: string, body: string, note: string | null): Promise<unknown> => call<unknown>("sales_suggest", { target, before, body, note })

/** The owner's decision on one waiting suggestion. */
export const salesSuggestDecide = (id: string, accept: boolean, reason: string | null): Promise<unknown> => call<unknown>("sales_suggest_decide", { id, accept, reason })

/** The author takes their own waiting suggestion back. */
export const salesSuggestRemove = (id: string): Promise<unknown> => call<unknown>("sales_suggest_remove", { id })

/** The chat funnel's words, per brand, stage by stage. */
export const salesFunnelText = async (): Promise<FunnelBrand[]> => listOf<FunnelBrand>(await call<unknown>("sales_funnel_text"), "brands")

/** The openers of one brand (hogwarts: the school variants), the active ones first. */
export const salesOpeners = async (brand: string): Promise<Opener[]> => listOf<Opener>(await call<unknown>("sales_openers", { brand }), "items")
