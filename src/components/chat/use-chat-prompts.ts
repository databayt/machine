"use client";

// chat — the gate's pool of repeated prompts: ghost text, the hint under the first message and its options
import type { IntentHint } from "../intent/types";
import type { PoolEntry } from "../gate/types";
import { complete } from "../gate/pool-pure";
import { gatePool } from "../gate/actions";
import { intentOptions, intentRead } from "../intent/actions";
import { poolItems } from "./home-ctx";
import { readHint } from "../intent/hint";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Bag4 } from "./chat-bag";

export function useChatPrompts(s: Bag4) {
  const {
    inApp, ctx, isEmpty, gateKit, task, session, stageChat, stationRef, messages, hintState, sessionDept, hidden,
    rejected,
  } = s;
  // The gate's pool: what this department's people send again and again. It feeds the empty box's suggestions
  // and the ghost text; Rust rebuilds it after every record, so it is read again whenever a new chat opens.
  const [pool, setPool] = useState<{ dept: string; list: PoolEntry[] }>({ dept: "", list: [] });
  useEffect(() => {
    if (!inApp || !ctx.dept || !isEmpty) return;
    let live = true;
    void gatePool("", ctx.dept, 200).then((list) => live && setPool({ dept: ctx.dept, list }));
    return () => {
      live = false;
    };
  }, [inApp, ctx.dept, isEmpty]);
  /** The completion of the line under the caret (ghost text), from the pool ranked for this department. */
  const ghost = useCallback(
    async (prefix: string): Promise<string | null> => {
      if (!ctx.dept) return null;
      const list = await gatePool(prefix, ctx.dept, 200);
      return complete(prefix, list, ctx.dept, Date.now())[0]?.completion ?? null;
    },
    [ctx.dept],
  );

  /**
   * What the first message still lacks (Rust reads it; the grey words are never inserted) and the options for it. The same inputs
   * `prepare` reads at send time, and only where `sendRouted` would run the full gate: a reply, a task's chat, a stage chat or a
   * filled formula has none.
   */
  const hint = useCallback(
    async (text: string): Promise<IntentHint | null> => {
      if (!gateKit || task || session || stageChat.current || stationRef.current || messages.some((m) => !m.result && !m.command)) return null;
      const before = hintState.current;
      const out = await readHint(
        text,
        { selectedDept: sessionDept.current ?? ctx.dept, repo: ctx.repo || null, hidden: hidden ?? [], rejected: [...rejected.current], fallback: gateKit.categories.fallback },
        before,
        { read: intentRead, options: intentOptions },
      );
      // A pick, a skip, an empty box or a send while Rust was reading changed what is remembered: this answer does not overwrite it.
      if (hintState.current === before) hintState.current = out.state;
      return out.hint;
    },
    [gateKit, task, session, messages, hidden, ctx.dept, ctx.repo],
  );
  /** An option was picked: its words are in the box; the pick counts while they stay there. */
  const onPickOption = useCallback((slot: string, o: { value: string }) => {
    const rest = hintState.current.picks.filter((p) => p.slot !== slot);
    hintState.current = { ...hintState.current, picks: [...rest, { slot, value: o.value }] };
  }, []);
  /** Esc, or ✕ on a row: the detail is not asked again for this message. */
  const onSkipSlot = useCallback((slot: string) => {
    const was = hintState.current;
    hintState.current = { ...was, skipped: was.skipped.includes(slot) ? was.skipped : [...was.skipped, slot], free: was.free?.slot === slot ? null : was.free };
  }, []);

  /** The department's repeated prompts, as the ranker's pool. */
  const poolList = useMemo(() => (pool.dept === ctx.dept ? poolItems(pool.list, ctx.dept) : []), [pool, ctx.dept]);
  return {
    pool, setPool, ghost, hint, onPickOption, onSkipSlot, poolList,
  };
}
