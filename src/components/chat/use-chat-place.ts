"use client";

// chat — keeps this chat safe over a silent update: its address is opened again only once its words can be read back from
// disk; until then, and while something is unsent in the box, the update waits.
import { useEffect, useState } from "react";
import { seatThread } from "../brainstorm/actions";
import { useChatAddress, useHoldUpdate } from "../health/place";
import { chatTranscript } from "./actions";
import type { Bag } from "./chat-bag";
import { peekThread, seatHref } from "./seat-thread-pure";

/** A chat that is nowhere on disk (a command's result, another agent's run) is kept on the screen this long, then the update goes first. */
const UNSAVED_MS = 12 * 3_600_000;

export function useChatPlace({ messages, session, busy, boxHas, lang }: Pick<Bag, "messages" | "session" | "busy" | "boxHas" | "lang">) {
  const [saved, setSaved] = useState<string | null>(null);
  const count = messages.length;
  useEffect(() => {
    setSaved(null);
    if (!count || busy) return;
    let live = true;
    const thread = peekThread();
    const find = async () => {
      if (session && (await chatTranscript(session)).length) return `/${lang}/?s=${encodeURIComponent(session)}`;
      const t = !session && thread ? await seatThread(thread) : null;
      return t?.turns.length ? seatHref(lang, t) : null;
    };
    find().then((url) => live && setSaved(url), () => null);
    return () => {
      live = false;
    };
  }, [count, session, busy, lang]);
  useChatAddress(saved);
  useHoldUpdate(boxHas);
  useHoldUpdate(count > 0 && saved === null, UNSAVED_MS);
}
