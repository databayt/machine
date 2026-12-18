"use client";

// chat — a message that could not run, kept over an app restart. It goes back in the box; the person presses Send.
import { useEffect } from "react";
import type { Bag } from "./chat-bag";

const KEY = "kun.chat.held";
const DAY = 86_400_000;

export function holdMessage(text: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ text, at: Date.now() }));
  } catch {}
}

export function dropHeld(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

function takeHeld(): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const held = JSON.parse(raw) as { text?: unknown; at?: unknown };
    dropHeld();
    return typeof held.text === "string" && typeof held.at === "number" && Date.now() - held.at < DAY ? held.text : null;
  } catch {
    return null;
  }
}

/** Once, when an empty chat opens: the held message returns to the box. A chat opened for something else leaves it alone. */
export function useHeld({ messages, session, prompt, task, draft, setFill, fillN }: Pick<Bag, "messages" | "session" | "prompt" | "task" | "draft" | "setFill" | "fillN">) {
  useEffect(() => {
    if (messages.length || session || prompt || task || draft.current.trim()) return;
    const text = takeHeld();
    if (text) setFill({ text, focus: true, n: ++fillN.current });
  }, []);
}
