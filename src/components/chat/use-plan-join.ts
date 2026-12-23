"use client";

// chat — a plan has ended: its steps' answers become one answer in this chat, by one Claude turn
import { useEffect, useRef, useState } from "react";
import { gabrielResults } from "../gabriel/actions";
import { type PlanEnded, noteJoined, onEnded } from "../gabriel/ended";
import { command as commandCopy } from "./command-config";
import { fromSteps, holdsClients, joinPrompt } from "./join-pure";
import type { Bag11 } from "./chat-bag";

export function usePlanJoin(s: Bag11) {
  const now = useRef(s);
  now.current = s;
  const [waiting, setWaiting] = useState<PlanEnded | null>(null);
  const working = useRef(false);
  useEffect(() => onEnded((p) => (!p.auto || now.current.flags.current.oneRequest) && setWaiting(p)), []);
  const busy = s.jobId !== null;
  // A turn that runs finishes first.
  useEffect(() => {
    if (!waiting || busy || working.current) return;
    working.current = true;
    void (async () => {
      try {
        const { steps } = await gabrielResults(waiting.parent);
        const c = now.current;
        // The person sent something while the answers were read: it goes first, and this comes after it.
        if (c.jobId !== null) return;
        setWaiting(null);
        if (!steps.some((x) => x.answered)) return;
        noteJoined(waiting.parent);
        if (holdsClients(steps)) c.markPrivate(); // what follows in this chat files no public issue
        await c.send(c.t(commandCopy.joinAsk), c.messages, null, { askAs: joinPrompt(waiting.ask, fromSteps(steps)) }, { target: "agent:claude", words: waiting.ask });
      } catch (e) {
        console.warn("the plan's answers could not be joined", e);
        setWaiting(null);
      } finally {
        working.current = false;
      }
    })();
  }, [waiting, busy]);
}
