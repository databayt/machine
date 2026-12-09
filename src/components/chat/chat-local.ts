"use client";

// chat — turns written locally: no model runs
import type { PrivacyStop } from "./private-pure";
import { mentionCopy } from "./mention-config";
import type { Bag12 } from "./chat-bag";

/** The one line a private chat says when a send would leave Kun and Claude. */
export const stopLine = (stop: Exclude<PrivacyStop, null>, isAr: boolean): string => {
  const c = stop === "image" ? mentionCopy.stopImage : stop === "issue" ? mentionCopy.stopIssue : mentionCopy.stopAgent;
  return isAr ? c.ar : c.en;
};

export function localTurns(s: Bag12) {
  const { setMessages, scrollToBottom } = s;
  /** A command and its reply, written locally: no model runs, and the next message is still a chat's first. */
  const say = (typed: string, body: string) => {
    setMessages((all) => [
      ...all,
      { role: "user", text: typed, tools: [], live: null, local: true, front: "answer", command: true },
      { role: "assistant", text: body, tools: [], live: null, local: true, front: "answer", command: true },
    ]);
    requestAnimationFrame(() => scrollToBottom());
  };
  return {
    say,
  };
}
