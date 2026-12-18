"use client";

// chat — the run's plumbing: busy, the next-message suggestion, stop, scrolling, the stream's events and the ledger's close
import { lastRunIndex } from "./voice-lines-pure";
import type { Event } from "../driver/types";
import type { GateSource, Outcome } from "../gate/types";
import type { Message } from "./message";
import type { RunTrace } from "./trace-pure";
import { brainFallbackState } from "../model/actions";
import { busStop } from "../door/actions";
import { copy } from "./config";
import { gateFinish, speakReplyIfAvailable } from "../gate/actions";
import { parseTurn } from "./block-pure";
import { draftText, finishParts, foldPart } from "./parts-pure";
import { doMarkers } from "./actions";
import { stripDoMarkers } from "./do-pure";
import { limitOf } from "./limit-pure";
import { logTurn } from "../voice/turn-actions";
import { plainFailure } from "./ready-pure";
import { replyRow } from "../voice/turn-pure";
import { speak } from "../voice/actions";
import { speakSummary } from "../gate/pure";
import { stageSessionKey } from "./stage-pure";
import { stop } from "./actions";
import { useCallback, useEffect, useRef, useState } from "react";
import { useChatQueue } from "./use-chat-queue";
import { useStickToBottom } from "./use-stick-to-bottom";
import { useSuggest } from "./use-suggest";
import type { Bag5 } from "./chat-bag";

/** How often a streaming answer is drawn. */
const DRAW_MS = 60;

export function useChatRun(s: Bag5) {
  const {
    jobId, messages, privChat, stageChat, ctx, stoppedRef, imageJob, setMessages, setSession, speakRef, isAr,
    chatPrivate, t, draft, fillN, setFill,
  } = s;
  const busy = jobId !== null;
  /** Runs that ended well: each one asks for the grey next message. */
  const [ended, setEnded] = useState(0);
  const suggested = useSuggest({ ended, messages, busy, off: privChat || !!stageChat.current, dept: ctx.dept });
  /** Stop: a run is stopped in Rust; a send still being prepared (refine runs first) never starts. */
  const stopRaw = () => {
    if (!jobId) return;
    stoppedRef.current.add(jobId);
    void (imageJob.current === jobId ? busStop(jobId) : stop(jobId));
  };
  /** The person's Stop: the queue behind the turn pauses (the queue's own "send now" uses `stopRaw`). */
  const userStop = useRef(false);
  const stopJob = () => {
    if (jobId) userStop.current = true;
    stopRaw();
  };
  const last = messages.at(-1);
  const lastRun = messages[lastRunIndex(messages)];
  /** Messages sent while a turn runs wait here and go one by one when it ends well. */
  const queue = useChatQueue({ busy, failed: !!lastRun?.error, userStop, stopRaw, draft, fillN, setFill });
  /** The last real turn: a result an app sent back, or a command and its reply, is not one (Accept, the wizard and the follow-ups belong to the turn before it). */
  const lastIdx = messages.findLastIndex((m) => !m.result && !m.command);
  const lastTurn = lastIdx >= 0 ? messages[lastIdx] : undefined;
  const {
    ref: scrollRef,
    onScroll,
    away,
    scrollToBottom,
  } = useStickToBottom(
    `${messages.length}.${last?.text.length ?? 0}.${last?.tools.length ?? 0}.${last?.live}.${last?.parts?.length ?? 0}.${draftText(last?.parts).length}`,
  );

  /** A menu under the box in a chat grows the bottom bar and shrinks the conversation: a reader at the end stays at the end. */
  const keepEnd = useCallback(() => {
    if (!away) requestAnimationFrame(() => scrollToBottom(false));
  }, [away, scrollToBottom]);

  const patchLast = useCallback((f: (m: Message) => Message) => {
    setMessages((all) => {
      const at = lastRunIndex(all);
      return all.map((m, i) => (i === at ? f(m) : m));
    });
  }, []);

  // A finished reply that carried markers: Rust checks them against the allowlist, the ones that pass become rows (the text is already clean).
  const pendingRaw = lastRun?.doRaw;
  useEffect(() => {
    if (!pendingRaw) return;
    let live = true;
    void doMarkers(pendingRaw).then((acts) => {
      if (live) setMessages((all) => all.map((m) => (m.doRaw === pendingRaw ? { ...m, doRaw: undefined, doActions: acts.length ? acts : undefined } : m)));
    });
    return () => {
      live = false;
    };
  }, [pendingRaw]);

  /** A stage chat remembers its session, so the stage's discussion is its own chat next time. */
  const rememberStageSession = useCallback((id: string) => {
    const s = stageChat.current;
    if (!s) return;
    try {
      localStorage.setItem(stageSessionKey(s.film, s.stage), id);
    } catch {}
  }, []);

  /** When this run's first text arrived (ms, `Date.now()`): the turn log's first token of a spoken reply. */
  const firstText = useRef<number | null>(null);
  /** Pieces of the block being written, drawn a few times a second: one draw per piece would parse the answer hundreds of times. */
  const pieces = useRef<{ text: string; timer: ReturnType<typeof setTimeout> | null }>({ text: "", timer: null });
  const drawPieces = useCallback(() => {
    const p = pieces.current;
    if (p.timer) clearTimeout(p.timer);
    const text = p.text;
    pieces.current = { text: "", timer: null };
    if (text) patchLast((m) => ({ ...m, parts: foldPart(m.parts ?? [], { kind: "delta", text }) }));
  }, [patchLast]);
  const onEvent = useCallback(
    (e: Event) => {
      if (e.kind === "delta") {
        firstText.current ??= Date.now();
        pieces.current.text += e.text;
        pieces.current.timer ??= setTimeout(drawPieces, DRAW_MS);
        return;
      }
      drawPieces();
      // A tool still running when the next thing arrives has finished.
      const settle = (m: Message): Message =>
        m.live ? { ...m, tools: [...m.tools, m.live], live: null } : m;
      switch (e.kind) {
        case "started":
          firstText.current = null;
          setSession(e.session);
          rememberStageSession(e.session);
          break;
        case "text":
          firstText.current ??= Date.now();
          patchLast((m) => ({
            ...settle(m),
            parts: foldPart(m.parts ?? [], e),
            text: m.text ? `${m.text}\n\n${e.text}` : e.text,
          }));
          break;
        case "tool":
          patchLast((m) => ({ ...settle(m), parts: foldPart(m.parts ?? [], e), live: e.name }));
          break;
        case "toolresult":
          patchLast((m) => ({ ...settle(m), parts: foldPart(m.parts ?? [], e) }));
          break;
        case "done":
          if (e.session) {
            setSession(e.session);
            rememberStageSession(e.session);
          }
          if (speakRef.current && e.ok && e.result)
            void speak(parseTurn(e.result).prose, isAr ? "ar" : "en").catch(() => {});
          patchLast((m) => {
            const failed = !e.ok && e.result !== "stopped";
            const why = failed ? plainFailure(e.result ?? "", isAr, chatPrivate.current) : null;
            // A finished turn that ends with a block: questions show the wizard, a plan the plan card, a spec the spec card.
            // A run stopped in the middle of a block keeps what was written.
            const raw = [m.text, draftText(m.parts)].filter(Boolean).join("\n\n") || e.result || "";
            const { prose, questions, plan, spec, remember } = failed
              ? { prose: raw, questions: null, plan: null, spec: null, remember: null }
              : parseTurn(stripDoMarkers(raw));
            return {
              ...settle(m),
              streaming: false,
              parts: finishParts(foldPart(m.parts ?? [], e), failed ? (x) => x : (x) => parseTurn(stripDoMarkers(x)).prose),
              text: prose,
              // A setup reply ends with markers: they leave the text now; Rust checks them below and the allowed ones become rows.
              doRaw: !failed && raw.includes("[[do:") ? raw : undefined,
              asked: questions,
              planBlock: plan,
              spec,
              remember,
              error: failed ? (why?.kind ? why.text : t(copy.runError)) : undefined,
              failKind: why?.kind ?? undefined,
              limit: failed ? (limitOf(e.result ?? "", Date.now()) ?? m.limit) : undefined,
            };
          });
          break;
        case "blocked":
          patchLast((m) => ({ ...settle(m), streaming: false, parts: foldPart(m.parts ?? [], e), error: e.message, blocked: { why: e.why, fixes: e.fixes, seat: e.seat } }));
          break;
        case "error":
          patchLast((m) => {
            const why = plainFailure(e.message, isAr, chatPrivate.current);
            return { ...settle(m), streaming: false, parts: foldPart(m.parts ?? [], e), error: why.text, failKind: why.kind ?? undefined, limit: limitOf(e.message, Date.now()) ?? undefined };
          });
          break;
      }
    },
    [patchLast, drawPieces, isAr, t, rememberStageSession],
  );

  /**
   * The run ended: the ledger learns how (a session that fell back to a free route counts as `fallback`), and a spoken
   * message is answered aloud, in at most 300 characters, when the voice feature can (and read-aloud is not already on).
   */
  const closeGate = useCallback(
    async (gateId: string, end: Outcome | null, startedAt: number, sid: string | null, source: GateSource | undefined, finalText: string, trace: RunTrace) => {
      let outcome: Outcome = end ?? "fail";
      if (outcome === "ok" && sid && (await brainFallbackState(sid).catch(() => null))) outcome = "fallback";
      // The trace goes to the local ledger line only (sync strips it before upload).
      void gateFinish(gateId, outcome, Date.now() - startedAt, sid, trace);
      if (source === "voice" && outcome !== "fail" && !speakRef.current && finalText.trim()) {
        const lang = isAr ? "ar" : "en";
        const first = firstText.current;
        const spoken = Date.now();
        // Numbers only, on this computer: send to first text, to the voice, to the end of the speech (voice/turnlog.rs).
        void speakReplyIfAvailable(speakSummary(parseTurn(finalText).prose), lang).then((said) => {
          if (said) void logTurn(replyRow({ send: startedAt, firstToken: first !== null && first >= startedAt ? first : undefined, spoken, speechEnd: Date.now() }, { gate: gateId, lang }));
        });
      }
    },
    [isAr],
  );
  return {
    busy, ended, setEnded, suggested, stopJob, queue, last, lastIdx, lastTurn, scrollRef, onScroll, away, scrollToBottom,
    keepEnd, patchLast, rememberStageSession, onEvent, closeGate,
  };
}
