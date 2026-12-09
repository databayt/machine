"use client";

// chat — the person's focus (sub, block, issue), the routes, and a new chat's warm-up and reset
import { EMPTY_HINT_STATE } from "../intent/hint";
import { type Focus, focusIssue } from "./focus";
import { fetchKey } from "./context-vector";
import { isFresh } from "../front/flow";
import { makeWarmer } from "../front/warm";
import { useEffect, useMemo, useRef } from "react";
import { warmLocal } from "../ondevice/actions";
import type { Bag2 } from "./chat-bag";

export function useChatFocus(s: Bag2) {
  const {
    pinned, pack, ctx, health, task, sprintOf, messages, session, inApp, hintState, setIntentView, carry, setRouteId,
  } = s;
  const routes = pinned?.routes ?? pack?.routes ?? [];
  const fKey = fetchKey({ dept: ctx.dept, repo: ctx.repo });
  const level = health.health?.level ?? "none";
  // The person's focus: the tab's sub-department, the repo's block and the open issue (the started task, else their own
  // open sprint task). The sprint comes from the board itself, so it is read from the last board of this department and
  // repo and the board is asked again only when the issue reference really changes: no loop.
  const issueIn = useMemo(
    () => focusIssue({ task, sprint: sprintOf.base === fKey ? sprintOf.sprint : null, login: ctx.profile?.login, dept: ctx.dept }),
    [task, sprintOf, fKey, ctx.profile?.login, ctx.dept],
  );
  const sprintNow = sprintOf.base === fKey ? sprintOf.sprint : null;
  const blockPath = ctx.block ? (ctx.blocks.find((b) => b.name === ctx.block)?.path ?? "") : "";
  const focus: Focus = {
    sub: ctx.sub,
    block: ctx.block,
    blockPath,
    issue: issueIn?.ref ?? null,
    issueTitle: issueIn?.title ?? null,
    issueLabels: null,
    sprintNumber: sprintNow?.number ?? null,
    sprintGoal: sprintNow ? sprintNow.goal.en || sprintNow.goal.ar || null : null,
  };
  /** The latest focus for the callbacks (fills, matches, refine), so none of them reads a stale one. */
  const focusRef = useRef(focus);
  focusRef.current = focus;

  // A new chat (or another department) starts on the pack's default route, unless ✨ just moved the
  // department on purpose and brought its route along.
  const isEmpty = messages.length === 0;
  // A new chat warms the 2B on this computer (the first message's fallback) so a decision needs no start-up: once when the chat
  // opens fresh, again on focus or a first keystroke, at most once per 30 s. Nothing is shown; Rust does nothing when it is off.
  const warmer = useRef<(() => void) | null>(null);
  if (!warmer.current) warmer.current = makeWarmer(warmLocal);
  const freshChat = isFresh(messages, session);
  useEffect(() => {
    if (inApp && freshChat) warmer.current?.();
  }, [inApp, freshChat]);
  // A new chat, and a chat that began, both leave the last message's picks behind.
  useEffect(() => {
    hintState.current = EMPTY_HINT_STATE;
    setIntentView(null);
  }, [isEmpty]);
  useEffect(() => {
    if (!isEmpty) return;
    const kept = carry.current;
    if (kept && kept.dept === ctx.dept) {
      carry.current = null;
      setRouteId(kept.route);
    } else setRouteId(null);
  }, [ctx.dept, isEmpty]);
  return {
    routes, fKey, level, issueIn, sprintNow, blockPath, focus, focusRef, isEmpty, warmer, freshChat,
  };
}
