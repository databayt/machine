"use client";

// chat — send: one turn through the gate, the front layer and the agent, with its trace
import { chatMode } from "./permission-mode";
import { chatPay } from "./chat-pay";
import { opensWithSlash } from "./permission-pure";
import type { Aware } from "../gabriel/types";
import type { Event } from "../driver/types";
import type { Family } from "./model-pure";
import type { FrontOutcome } from "../front/types";
import type { GateSource, Outcome } from "../gate/types";
import type { IntentPick } from "../intent/types";
import { KUN, laneOf, readTarget, setChatPick } from "./target-pure";
import { chatThread } from "./seat-thread-pure";
import type { Message } from "./message";
import { type RunTrace, emptyTrace, traceAware, traceFront, traceGate, traceOptions, traceReduce } from "./trace-pure";
import { answerPrivate, hasCrm, privacyStop, readable, restoreCrm } from "./private-pure";
import { ask } from "./actions";
import { attachBusAnswers, formatHandoff } from "./bus-pure";
import { attachTalk, nothingSaid } from "./voice-lines-pure";
import { awareLine, awareOf, carriesAware } from "./aware-pure";
import { currentFront } from "../front/actions";
import { doing } from "../intent/doing-pure";
import { detectBlock, shortTitle } from "./block-name";
import { localRefs, mergeDirs } from "./mention-pure";
import { panelChoices } from "../gear/pure";
import { requestSignals } from "./request-pure";
import { closeTurn } from "./parts-pure";
import { plainFailure } from "./ready-pure";
import { prepare } from "../gate/actions";
import { rememberJob } from "./bus-result-pure";
import { speak } from "../voice/actions";
import { stopLine } from "./chat-local";
import { useCallback, useEffect, useRef } from "react";
import { disarm, onSession } from "./limit-store";
import { limitCopy } from "./limit-config";
import type { Bag6 } from "./chat-bag";
import { SPEC_FORMULA } from "../pack/formula-id";

export function useChatSend(s: Bag6) {
  const {
    messages, busy, starter, chatPrivate, chatCites, isArRef, setMessages, markPrivate, stationRef, tapRef, sourceRef, setFill,
    runModel, setFormulaModel, setFormulaEffort, busJobs, setJobId, routes, chatDirs, stageChat, scrollToBottom,
    sessionDept, session, frontSkip, patchLast, onEvent, ctx, chatRepo, rejected, isAr, catalog, hidden, focusRef,
    explainRef, setFirstScores, setFirstDept, setPinned, late, stoppedRef, speakRef, sessionCtx, lastRunLane,
    busAnswers, awareIn, flags, teamRef, task, setEnded, closeGate, intent, routeId,
  } = s;
  const send = useCallback(
    async (
      prompt: string,
      base: Message[] = messages,
      route?: string | null,
      extra?: Pick<Message, "answers" | "declined" | "card" | "askAs">,
      opts?: {
        /** Overrides the chat's session for this run (a stage chat resumes its own). */
        session?: string | null;
        /** The chat's title in Sessions. */
        title?: string;
        /** The formula the run comes from, stamped on the answer. */
        formula?: string;
        /** This run's model and effort (the state cannot be read back in the same tick). */
        model?: Family | null;
        effort?: string | null;
        /**
         * The main gate: `full` (a new chat's first message) scores the department, picks the route
         * and asks the lead with the playbook prompt; `record` only corrects the text and writes the ledger. The bubble keeps
         * what the person said; the agent is asked what the gate made of it.
         */
        gate?: { source: GateSource; mode: "full" | "record"; /** What the person picked from the box's options: they count while their words are in the text. */ picks?: IntentPick[] };
        /** What the agent is asked, when it is not what the bubble shows (a tool command: the bubble keeps what was typed). */
        askAs?: string;
        /** The person's own words, when the text is a filled formula (the company context reads them for a related task, never the formula). */
        words?: string;
        /** The folders this message tags or attaches; with the chat's earlier ones they go to `ask`. */
        dirs?: string[];
        /** A tool's run (`/blender`, `/filmcraft`): Claude with that tool loaded. */
        tool?: "blender" | "filmcraft";
        /** Run on this target for this send only, without moving the chat's (a tool run is Claude's). */
        target?: string;
      },
    ) => {
      const text = prompt.trim();
      if (!text || busy) return;
      starter.cancelPending(); // any send ends a pending start: it can never run later, in another chat
      // A private chat goes to Kun or Claude only: a send that would go elsewhere stops here, before anything starts.
      const priv = answerPrivate(hasCrm(text), chatPrivate.current);
      const stop = privacyStop({ priv, target: opts?.target ?? readTarget() });
      if (stop === "agent" && !opts?.target) setChatPick(KUN); // the person's own Claude may read it, and the picker shows it
      else if (stop) {
        const line = stopLine(stop, isArRef.current);
        setMessages([
          ...base,
          { role: "user", text, tools: [], live: null, local: true, front: "answer", command: true },
          { role: "assistant", text: line, tools: [], live: null, local: true, front: "answer", command: true },
        ]);
        return;
      }
      if (priv || hasCrm(text)) markPrivate();
      const seen = readable(text); // the gate, the front layer and the title never read the CRM record
      const timing = { formula: stationRef.current?.id ?? null, tTap: tapRef.current, tSend: Date.now() };
      tapRef.current = null;
      sourceRef.current = null;
      setFill(null);
      const { model: stateModel, effort: stateEffort } = runModel.current;
      const model = opts?.model !== undefined ? opts.model : stateModel;
      const effort = opts?.effort !== undefined ? opts.effort : stateEffort;
      setFormulaModel(null);
      setFormulaEffort(null);
      const id = crypto.randomUUID();
      rememberJob(busJobs.current, id);
      setJobId(id);
      const slash = opensWithSlash(text);
      const planning = chatMode() === "plan" && laneOf(opts?.target ?? readTarget()) === "claude";
      const ranInPlan = planning || routes.find((r) => r.id === route)?.mode === "plan";
      if (opts?.dirs?.length) chatDirs.current = mergeDirs(chatDirs.current, opts.dirs);
      // A web seat cannot open a file on this computer: it sees the path's name only. One line under the turn says so.
      const seatPath = (opts?.target ?? readTarget()).startsWith("seat:") && localRefs(text).length > 0;
      setMessages([
        ...base,
        { role: "user", text, tools: [], live: null, ...extra, ...(opts?.dirs?.length ? { dirs: opts.dirs } : {}), ...(seatPath ? { seatPath: true } : {}), ...(chatCites.current ? { private: true } : {}) },
        {
          role: "assistant",
          text: "",
          tools: [],
          live: null,
          streaming: true,
          route: route ?? null,
          plan: ranInPlan,
          record: ranInPlan ? (stationRef.current?.record ?? null) : null,
          // A stage discussion's turns never offer Accept: they end with Lock.
          formula: opts?.formula ?? (stageChat.current && !stageChat.current.fallback ? SPEC_FORMULA : undefined),
        },
      ]);
      requestAnimationFrame(() => scrollToBottom());
      const startedAt = Date.now();
      let askText = opts?.askAs ?? extra?.askAs ?? text;
      let askRoute = route ?? null;
      let askDept = sessionDept.current;
      let gateId = "";
      let lead = !!timing.formula || !!task || !!stageChat.current; // a department's lead works on a formula; Claude Code as it is does the rest
      let end: Outcome | null = null;
      let seenSession: string | null = opts?.session !== undefined ? opts.session : session;
      let finalText = "", talk = nothingSaid, told = false;
      // What the front layer made of a first message: run on (as ever), answer it, or open the split card.
      let front: FrontOutcome = { kind: "run", note: null };
      // A message whose split card was closed goes on without the front layer once; the next send, whatever it says, is a normal one.
      const skipFront = frontSkip.current === text;
      frontSkip.current = null;
      // How this run goes, folded under its reply: the gate, then every channel event.
      let trace: RunTrace = emptyTrace();
      const keepTrace = () => {
        const snap = trace;
        patchLast((m) => ({ ...m, trace: snap }));
      };
      const track = (e: Event) => {
        if (e.kind === "started") seenSession = e.session;
        else if (e.kind === "text") finalText = finalText ? `${finalText}\n\n${e.text}` : e.text;
        else if (e.kind === "done") {
          if (e.session) seenSession = e.session;
          if (e.result && e.ok) finalText = e.result;
          end = e.ok ? "ok" : "fail";
        } else if (e.kind === "error" || e.kind === "blocked") end = "fail";
        const nextTrace = traceReduce(trace, e, Date.now());
        if (nextTrace !== trace) {
          trace = nextTrace;
          keepTrace();
        }
        onEvent(e);
      };
      try {
        if (opts?.gate) {
          try {
            const g = await prepare({
              raw: seen.text,
              source: opts.gate.source,
              selectedDept: sessionDept.current ?? ctx.dept,
              repo: (chatRepo.current ?? ctx.repo) || null,
              rejected: rejected.current,
              lang: isAr ? "ar" : "en",
              hidden: hidden ?? [],
              mode: opts.gate.mode,
              picks: opts.gate.picks,
              route: route ?? null, routePicked: routeId !== null,
              // The front layer reads a first message only when it goes to Kun's own run (not a code agent or a chat seat the person picked).
              front: opts.gate.mode === "full" && readTarget() === KUN && !skipFront ? await currentFront() : null,
              private: priv, signals: flags.current.oneRequest ? requestSignals({ focus: focusRef.current, panel: late.gear.composedRef.current, isAr, agent: opts.target ?? readTarget(), model, effort, mode: chatMode() }) : null,
            });
            askText = restoreCrm(g.prompt, seen.rows);
            gateId = g.id; told = flags.current.oneRequest;
            lead ||= opts.gate.mode === "full" && !!g.gate.formula;
            front = g.front;
            trace = traceGate(trace, g.gate, g.stages.refine ?? null);
            if (opts.gate.mode === "full" && explainRef.current.length) trace = traceOptions(trace, explainRef.current);
            keepTrace();
            if (opts.gate.mode === "full") {
              intent.set(g.intentLane);
              setFirstScores(g.gate.scores ?? null);
              setFirstDept(g.department ?? askDept ?? ctx.dept);
              askRoute = g.route ?? askRoute;
              if (g.department) {
                askDept = g.department;
                sessionDept.current = g.department;
                setPinned({ dept: g.department, routes: g.pack?.routes ?? [], defaultRoute: g.pack?.default_route ?? null });
              }
              patchLast((m) => ({ ...m, route: askRoute, plan: g.plan || planning, record: g.plan ? (stationRef.current?.record ?? null) : null }));
            }
          } catch {
            // the gate never costs a send: the person's own text goes as typed
          }
        }
        if (!told && !opts?.askAs && !extra?.askAs && !stageChat.current && !slash) askText += panelChoices(late.gear.composedRef.current, isAr);
        // A stopped send did not use what the front layer made of it: its note says so. (Applied after the stop check, never before.)
        const stopped = stoppedRef.current.delete(id);
        if (front.note) {
          trace = traceFront(trace, front.note, stopped);
          keepTrace();
        }
        if (stopped) {
          track({ kind: "done", session: null, ok: false, result: "stopped" });
          return;
        }
        // Answered, or the split card in place of a run: no agent starts and no session begins, so the next message is a first message again.
        if (front.kind !== "run") {
          const kind = front.kind;
          setMessages((all) => all.map((m, n) => (n >= base.length ? { ...m, front: kind } : m)));
          if (front.kind === "answer") {
            const reply = front.reply;
            patchLast((m) => ({ ...m, text: reply }));
            finalText = reply;
            if (speakRef.current) void speak(reply, isAr ? "ar" : "en").catch(() => {});
          }
          end = "ok";
          return;
        }
        // A resumed chat keeps its own sub/block; otherwise the picks (or the block the text names) apply.
        const resumedCtx = sessionCtx.current;
        const askBlock = resumedCtx ? resumedCtx.block : ctx.block || detectBlock(seen.text, ctx.blocks.map((b) => b.name));
        const askSub = resumedCtx ? resumedCtx.sub : ctx.sub;
        const title = opts?.title ?? (opts?.gate ? shortTitle(seen.text, askBlock) : null);
        // Which lane this run goes to decides two things. An agent that takes over from another gets the chat so far, once
        // (Rust drops it where it is not allowed; a chat that held private work is never handed to another agent, even when
        // the department was changed since). Another model's answers (`/ask`) go along as data, once, never to a web seat.
        const runTarget = opts?.target ?? readTarget();
        const toSeat = runTarget.startsWith("seat:");
        const lane = laneOf(runTarget);
        const handoff =
          lastRunLane.current && lastRunLane.current !== lane && !toSeat && !(lane !== "claude" && answerPrivate(chatPrivate.current, base.some((m) => m.trace?.route?.dataClass === "private")))
            ? formatHandoff(base.filter((m) => !m.local && !m.error && m.text.trim()).map((m) => ({ role: m.role, text: m.text }))) || null
            : null;
        lastRunLane.current = lane;
        const bus = attachBusAnswers(askText, busAnswers.current, { toSeat: toSeat || slash, toClaude: lane === "claude" });
        if (bus.used) busAnswers.current = [];
        talk = attachTalk(bus.prompt, base, lane === "claude" && !slash);
        // The company context: a NEW chat on Kun's own Claude run only, never a resumed chat, another agent or a web seat, and never
        // with the setting off. The team is whatever was cached (nothing waits). `related` comes from the person's own words only.
        const askSession = opts?.session !== undefined ? opts.session : session;
        let aware: Aware | null = null;
        const air = awareIn.current;
        if (air.ctx && lane === "claude" && carriesAware({ target: runTarget, session: askSession, resumed: !!resumedCtx, setting: flags.current.aware })) {
          aware = awareOf(air.ctx, air.login, new Date(), { sprint: air.sprint, team: teamRef.current, doing: doing(Date.now(), priv), text: opts?.words !== undefined ? opts.words : opts?.gate ? seen.text : "" });
          if (aware) trace = traceAware(trace, awareLine(aware, isAr));
          if (aware) keepTrace();
        }
        await ask(talk.prompt, { jobId: id, aware, permission: chatMode(), pay: chatPay(), plain: !lead, session: opts?.session !== undefined ? opts.session : session, title, taskId: task ?? null, repo: (chatRepo.current ?? ctx.repo) || null, route: askRoute, ...intent.fill(model, effort, !stageChat.current && !task && !timing.formula && !opts?.tool), timing, department: askDept, sub: askSub || null, block: askBlock || null, target: opts?.target, handoff, tool: opts?.tool ?? null, dirs: chatDirs.current, private: chatCites.current, thread: toSeat ? chatThread() : null }, track);
      } catch (err) {
        end = "fail";
        const raw = String(err instanceof Error ? err.message : err);
        trace = traceReduce(trace, { kind: "error", message: raw.slice(0, 500) }); // the ledger keeps why, not just "fail"
        const why = plainFailure(raw, isArRef.current, chatPrivate.current);
        patchLast((m) => ({ ...m, streaming: false, error: why.text, failKind: why.kind ?? undefined }));
      } finally {
        const finalTrace = trace;
        patchLast((m) => ({ ...closeTurn(m, end === "ok"), trace: finalTrace, job: id }));
        setJobId(null);
        if (end === "ok") {
          setEnded((n) => n + 1);
          setMessages(talk.told);
          if (seenSession) disarm(seenSession); // the limit is over: nothing is left to wait for
        }
        if (gateId) void closeGate(gateId, end, startedAt, seenSession, opts?.gate?.source, finalText, finalTrace);
      }
    },
    [messages, busy, session, task, ctx.repo, ctx.dept, ctx.sub, ctx.block, ctx.blocks, routes, onEvent, patchLast, scrollToBottom, catalog, hidden, isAr, closeGate, markPrivate, starter, routeId],
  );
  // A chat waiting for a usage limit to lift continues by itself (the app's list outlives a restart; see limit-store.ts).
  const latest = useRef({ send, busy, isAr });
  latest.current = { send, busy, isAr };
  useEffect(() => {
    if (!session) return;
    return onSession(session, () => {
      const l = latest.current;
      if (l.busy) return false;
      void l.send(l.isAr ? limitCopy.continueText.ar : limitCopy.continueText.en);
      return true;
    });
  }, [session]);
  return {
    send,
  };
}
