// accounts — the TS face of mod.rs (IPC to the local Rust plugin). Null or empty outside the machine app; actions reject
// with one readable line. The page names a recipe id and an owner and nothing else: Rust checks both. No secret comes back.
import { Channel, invoke, isTauri } from "@tauri-apps/api/core"

import type { Event as DriverEvent } from "../driver/types"
import type { EntityInput, EntityView, PlanView, RecipeRow, StatusView } from "./types"

export type { EntityInput, EntityView, PlanView, RecipeRow, StatusView }

const P = "plugin:accounts|"

/** Who the accounts belong to; null outside the app. */
export async function entityGet(): Promise<EntityView | null> {
  if (!isTauri()) return null
  return invoke<EntityView>(`${P}entity_get`)
}

/** Saves the first-run form into entity.json (merged, never replaced). */
export const entitySet = (input: EntityInput) => invoke<EntityView>(`${P}entity_set`, { input })

/** The public recipe catalog. */
export async function accountsRecipes(): Promise<RecipeRow[]> {
  if (!isTauri()) return []
  return invoke<RecipeRow[]>(`${P}accounts_recipes`)
}

/** The ledger's accounts. `probe: false` skips the CLI probes: instant, with no `unrecorded`. */
export async function accountsStatus(probe: boolean): Promise<StatusView | null> {
  if (!isTauri()) return null
  return invoke<StatusView>(`${P}accounts_status`, { probe })
}

/** The checklist for one recipe and owner (`person`, `org` or `brand:<id>`). */
export const accountsPlan = (id: string, target: string) => invoke<PlanView>(`${P}accounts_plan`, { id, target })

/** Starts the agent with the account skill for one recipe and owner; its events stream to `onEvent`. Resolves with the agent that ran. */
export function accountsSetupWithAgent(id: string, target: string, onEvent: (e: DriverEvent) => void): Promise<string> {
  const channel = new Channel<DriverEvent>()
  channel.onmessage = onEvent
  return invoke<string>(`${P}accounts_setup_with_agent`, { id, target, channel })
}
