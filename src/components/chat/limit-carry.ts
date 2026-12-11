"use client";

// chat — "Continue on another lane": Rust's `chat_carry` builds a handoff from the session, opens a new session on lane a, o or f
// and returns its id. An app without the command (an older one) hides the button after the first call that says so.
import { invoke, isTauri } from "@tauri-apps/api/core";

export type CarryLane = "a" | "o" | "f";

export type Carry = { ok: true; session: string } | { ok: false; missing: boolean; why: string };

/** Whether an invoke failure means the app has no such command. */
export const isMissingCommand = (why: string): boolean => /not found|unknown command|not allowed|no such command/i.test(why);

export async function carryOver(session: string, lane: CarryLane): Promise<Carry> {
  if (!isTauri()) return { ok: false, missing: true, why: "outside the app" };
  try {
    const out = await invoke<{ session: string }>("plugin:chat|chat_carry", { session, lane });
    return { ok: true, session: out.session };
  } catch (e) {
    const why = String(e instanceof Error ? e.message : e);
    return { ok: false, missing: isMissingCommand(why), why };
  }
}
