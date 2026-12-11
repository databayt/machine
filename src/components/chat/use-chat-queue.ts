"use client";

// chat — the queue hook: messages sent while a turn runs wait here (any lane: Machine holds them) and go one by one
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Fill } from "./composer-props";
import { EMPTY, type Ending, type QueueItem, type QueueState, edit, enqueue, remove, resume, settle, take } from "./queue-pure";

/** What the queue reads from the chat: whether a turn runs, whether the last one failed, and the box. */
export interface QueueIn {
  busy: boolean;
  /** The last turn ended in an error. */
  failed: boolean;
  /** Set by Stop; the queue reads and clears it when the turn ends. */
  userStop: MutableRefObject<boolean>;
  /** Stops the running turn (the queue never marks it as the person's Stop). */
  stopRaw: () => void;
  draft: MutableRefObject<string>;
  fillN: MutableRefObject<number>;
  setFill: Dispatch<SetStateAction<Fill | null>>;
}

export function useChatQueue({ busy, failed, userStop, stopRaw, draft, fillN, setFill }: QueueIn) {
  const [state, setState] = useState<QueueState>(EMPTY);
  const ref = useRef(state);
  const commit = useCallback((q: QueueState) => {
    ref.current = q;
    setState(q);
  }, []);
  /** How a queued message is sent: set by the chat's submit, which owns commands, the gate and the routes. */
  const dispatch = useRef<(item: QueueItem) => void>(() => {});
  /** "Send now" while a turn runs: the row that goes the moment the stopped turn is over. */
  const now = useRef<QueueItem | null>(null);
  const was = useRef(busy);

  useEffect(() => {
    const before = was.current;
    was.current = busy;
    if (busy && !before) {
      userStop.current = false;
      // The person went on with a message of their own: the pause is over, what is queued goes when this turn ends well.
      if (ref.current.paused) commit({ ...ref.current, paused: false });
    }
    if (!busy && before) {
      const ending: Ending = userStop.current ? "stopped" : failed ? "error" : "ok";
      userStop.current = false;
      const forced = now.current;
      now.current = null;
      if (forced) return dispatch.current(forced);
      const r = settle(ref.current, ending);
      commit(r.state);
      if (r.next) dispatch.current(r.next);
    }
  }, [busy]);

  const add = useCallback((text: string, source: "typed" | "voice", dirs: string[] = []) => {
    commit(enqueue(ref.current, { id: crypto.randomUUID(), text: text.trim(), source, dirs }));
  }, []);
  const drop = useCallback((id: string) => commit(remove(ref.current, id)), []);
  const editRow = useCallback((id: string) => {
    const r = edit(ref.current, id, draft.current, crypto.randomUUID());
    if (r.text === null) return;
    commit(r.state);
    setFill({ text: r.text, focus: true, n: ++fillN.current });
  }, []);
  /** Send now: with a turn running, it is stopped and this goes next; with none, it goes at once. */
  const sendNow = useCallback((id: string) => {
    const r = take(ref.current, id);
    if (!r.item) return;
    commit(r.state);
    if (was.current) {
      now.current = r.item;
      stopRaw();
    } else dispatch.current(r.item);
  }, [stopRaw]);
  const resumeQueue = useCallback(() => {
    const r = resume(ref.current);
    commit(r.state);
    if (r.next) dispatch.current(r.next);
  }, []);

  return { rows: state.items, paused: state.paused, add, drop, editRow, sendNow, resume: resumeQueue, dispatch };
}
