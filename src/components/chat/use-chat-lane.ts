"use client";

// chat — holds the chat's intent lane: read with the first message, changed by the chip, gone with the chat
import { type RefObject, useCallback, useRef, useState } from "react";
import type { IntentLane } from "../gate/types";
import { laneRun } from "./lane-pure";

export interface ChatIntent {
  value: IntentLane | null;
  ref: RefObject<IntentLane | null>;
  set: (next: IntentLane | null) => void;
  fill: (model: string | null, effort: string | null, open: boolean) => ReturnType<typeof laneRun>;
}

export function useChatLane(): ChatIntent {
  const [value, setValue] = useState<IntentLane | null>(null);
  /** The same value for `send`, which reads it in the tick it was set. */
  const ref = useRef<IntentLane | null>(null);
  const set = useCallback((next: IntentLane | null) => {
    ref.current = next;
    setValue(next);
  }, []);
  const fill = useCallback((model: string | null, effort: string | null, open: boolean) => laneRun(ref.current, model, effort, open), []);
  return { value, ref, set, fill };
}
