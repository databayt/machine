"use client";

// chat — chats waiting for a usage limit to lift. One list for the app (so it survives a restart), one timer per chat; when the
// time comes the open chat sends "continue" itself, and a chat that is not open does it the moment it is opened.
import { useSyncExternalStore } from "react";
import { type Arm, ARMS_KEY, RESUME_PAD_MS, armFor, delayOf, parseArms, withArm, withoutArm } from "./limit-pure";

/** setTimeout keeps at most this many ms. */
const MAX_DELAY = 2 ** 31 - 1;
const RETRY_MS = 5_000;

let arms: Arm[] | null = null;
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();
/** The chat that is open for a session: runs the resume and answers whether it did (false: a turn is running, try again). */
const handlers = new Map<string, () => boolean>();

function all(): Arm[] {
  if (arms) return arms;
  let json: string | null = null;
  try {
    json = localStorage.getItem(ARMS_KEY);
  } catch {}
  arms = parseArms(json);
  return arms;
}

function save(next: Arm[]) {
  arms = next;
  try {
    localStorage.setItem(ARMS_KEY, JSON.stringify(next));
  } catch {}
  for (const l of listeners) l();
}

function schedule(session: string) {
  const old = timers.get(session);
  if (old) clearTimeout(old);
  timers.delete(session);
  const a = armFor(all(), session);
  if (!a) return;
  timers.set(session, setTimeout(() => fire(session), Math.min(delayOf(a, Date.now()), MAX_DELAY)));
}

function fire(session: string) {
  timers.delete(session);
  const a = armFor(all(), session);
  if (!a) return;
  // A very long wait ends in several steps.
  if (Date.now() < a.at + RESUME_PAD_MS) return schedule(session);
  const h = handlers.get(session);
  // No chat is open for it: it stays armed and goes the moment the chat opens.
  if (!h) return;
  if (h()) disarm(session);
  else timers.set(session, setTimeout(() => fire(session), RETRY_MS));
}

/** Waits for the limit to lift, then continues this session. `at` is the reset (ms since 1970). */
export function arm(session: string, at: number) {
  save(withArm(all(), { session, at }));
  schedule(session);
}

export function disarm(session: string) {
  const t = timers.get(session);
  if (t) clearTimeout(t);
  timers.delete(session);
  if (armFor(all(), session)) save(withoutArm(all(), session));
}

/** The open chat of `session` takes over its resume: due now, it runs at once; otherwise at the time. Returns the release. */
export function onSession(session: string, handler: () => boolean): () => void {
  handlers.set(session, handler);
  schedule(session);
  return () => {
    if (handlers.get(session) === handler) handlers.delete(session);
    const t = timers.get(session);
    if (t) clearTimeout(t);
    timers.delete(session);
  };
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** When this session will continue by itself (ms since 1970), or null. */
export function useArmed(session: string | null): number | null {
  return useSyncExternalStore(
    subscribe,
    () => (session ? (armFor(all(), session)?.at ?? null) : null),
    () => null,
  );
}
