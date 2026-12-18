"use client";

// chat — what the empty home reads: the station's board, the chat's target, the gate's vocabulary and kit, the options log
import { clearChatLong } from "./chat-long";
import { clearChatPay } from "./chat-pay";
import { clearChatMode } from "./permission-mode";
import type { BoardSprint } from "../pack/types";
import { EMPTY_LOG, type HomeLog, logKey, parseLog, serializeLog, shownKey } from "./home-log";
import { clearChatPick, readPick, readTarget } from "./target-pure";
import { gateCategories, gatePacks, gateVocab } from "../gate/actions";
import { board as loadBoard, loadBoardAll } from "../pack/actions";
import { stationFocus } from "./focus";
import { useCallback, useEffect } from "react";
import type { Bag3 } from "./chat-bag";

export function useChatHome(s: Bag3) {
  const {
    inApp, ctx, isEmpty, level, setSprintOf, fKey, focusRef, setBoardAll, setBoard, setTarget, setPickNow, setVocab,
    setGateKit, logRef, setHomeLog,
  } = s;
  // The station's candidates: asked when the home shows, and again only when the department or repo (or the health light)
  // changes. Sub, block, target, model, effort and gear picks re-rank these locally, with no spawn. It never blocks the home: a
  // kun with no `--all` falls back to the older board, and an empty answer means the pack's quick actions show instead.
  useEffect(() => {
    if (!inApp || !ctx.dept || !isEmpty) return;
    let live = true;
    const lvl = level === "none" ? null : level;
    const keep = (sprint: BoardSprint | null) => setSprintOf((was) => (was.base === fKey && was.sprint === sprint ? was : { base: fKey, sprint }));
    void (async () => {
      const all = await loadBoardAll(ctx.dept, ctx.repo || null, lvl, stationFocus(focusRef.current));
      if (!live) return;
      if (all && all.candidates.length > 0) {
        setBoardAll({ key: fKey, value: all });
        keep(all.sprint);
        return;
      }
      const value = await loadBoard(ctx.dept, ctx.repo || null, lvl, stationFocus(focusRef.current));
      if (!live) return;
      setBoardAll({ key: fKey, value: null });
      setBoard({ base: fKey, value });
      keep(value.sprint);
    })();
    return () => {
      live = false;
    };
  }, [inApp, ctx.dept, ctx.repo, level, isEmpty, fKey]);

  // The chat's target (kun, a code agent, a seat) is part of the vector: it follows the picker.
  useEffect(() => {
    const sync = () => {
      const t = readTarget();
      setTarget(t);
      setPickNow(readPick(t));
    };
    // A chat opened from Sessions, or the page opened again, is another chat: it starts from the saved pick.
    clearChatPick();
    clearChatMode();
    clearChatPay();
    clearChatLong();
    sync();
    window.addEventListener("kun:chat-target", sync);
    return () => window.removeEventListener("kun:chat-target", sync);
  }, []);
  // The gate's vocabulary: the live spelling's dictionary and hotwords (cached by the gate).
  useEffect(() => {
    if (inApp !== true) return;
    void gateVocab().then(setVocab).catch(() => {});
  }, [inApp]);
  // The packs and categories the hint reads. Unreadable (outside the app, or the files missing): there is simply no hint.
  useEffect(() => {
    if (inApp !== true) return;
    let live = true;
    void Promise.all([gatePacks(), gateCategories()])
      .then(([packs, categories]) => live && packs.length && categories.categories.length && setGateKit({ packs, categories }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [inApp]);
  // What the home remembers about this department's options.
  useEffect(() => {
    if (!inApp || !ctx.dept) return;
    try {
      logRef.current = parseLog(localStorage.getItem(shownKey(ctx.dept)), localStorage.getItem(logKey(ctx.dept)));
    } catch {
      logRef.current = EMPTY_LOG;
    }
    setHomeLog(logRef.current);
  }, [inApp, ctx.dept]);
  // A new chat reads the counts the last home bumped, so a row shown three times and never tapped goes stale.
  useEffect(() => {
    if (isEmpty) setHomeLog(logRef.current);
  }, [isEmpty]);
  const saveLog = useCallback(
    (next: HomeLog) => {
      logRef.current = next;
      try {
        const out = serializeLog(next);
        localStorage.setItem(shownKey(ctx.dept), out.shown);
        localStorage.setItem(logKey(ctx.dept), out.log);
      } catch {
        // private mode: the counts last until the page closes
      }
    },
    [ctx.dept],
  );
  return {
    saveLog,
  };
}
