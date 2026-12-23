"use client";

// chat — sending on the chosen route, and Accept
import { cutBefore, lastRunIndex } from "./voice-lines-pure";
import type { GateSource } from "../gate/types";
import type { IntentPick } from "../intent/types";
import type { Message } from "./message";
import { acceptFiles, answerPrivate, hasCrm, privacyStop, readable } from "./private-pure";
import { acceptMessage, filedQuery, orderMessage } from "./accept";
import { isFresh } from "../front/flow";
import { mentionTarget, readTarget, setChatPick } from "./target-pure";
import { carryLine, carryToClaude } from "./seat-handoff";
import { handoffIntent, routeBySeat } from "./seat-route-pure";
import { peekThread } from "./seat-thread-pure";
import { namedUnready } from "./ready-pure";
import { leavePlan } from "./permission-mode";
import { opensWithSlash } from "./permission-pure";
import { planFile } from "./block-pure";
import { savePlan } from "../production/actions";
import { stopLine } from "./chat-local";
import type { Bag15 } from "./chat-bag";

export function chatRoute(s: Bag15) {
  const {
    stationRef, messages, session, task, stageChat, cmdData, ready, isAr, say, targetRows, chatPrivate, chatCites, send, chosen,
    setFiling, working, setMessages, setRouteId, gear, filmRef, editAt, router, lang, busy,
  } = s;
  /** Sends on the chosen route. A reply to a plan stays on the plan route: it answers or changes the plan. */
  const sendRouted = (text: string, source: GateSource = "typed", picks: IntentPick[] = [], dirs: string[] = [], route?: string | null, over?: { base: Message[]; card?: { sentence: string } }): Promise<void> | void => {
    // A filled work order is for someone else: sending it asks the lead to create the issue, not to do the work.
    const order = stationRef.current?.record === "issue" ? stationRef.current : null;
    // The main gate: a new chat's first message gets the whole pipeline; a reply, a filled formula and a work order are only
    // corrected and recorded; a task's run and a stage chat are not the gate's.
    // Edit: the turn being edited and its answer give way; the run starts from what came before.
    const at = editAt.current;
    editAt.current = null;
    const base = at !== null && messages[at]?.role === "user" ? cutBefore(messages, at) : over?.base;
    const fresh = isFresh(base ?? messages, session) && !stationRef.current;
    // A `/skill` goes to Claude exactly as typed: the gate corrects and rewrites, so it stays out.
    const gate = task || stageChat.current || order || opensWithSlash(text) ? undefined : { source, mode: fresh ? ("full" as const) : ("record" as const), picks };
    // Delegation by name: a first message that starts "ask Codex to…" moves the target (and the picker) to that agent.
    // The gate still runs as ever; rows not loaded yet means no mention, never a wait.
    // "Ask Codex to…" naming a target that exists but is not ready: the reason, the words stay in the turn.
    if (fresh && gate) {
      const why = namedUnready("mention", readable(text).text, cmdData.snap.hidden, ready, isAr);
      if (why) return say(text.trim(), why);
    }
    if (fresh && gate && targetRows) {
      const to = mentionTarget(readable(text).text, targetRows);
      // A private chat is never moved to another agent by name: the send stops, the target stays.
      if (to && privacyStop({ priv: answerPrivate(hasCrm(text), chatPrivate.current), target: to })) return say(text.trim(), stopLine("agent", isAr));
      // For this chat only: the next new chat starts on the default again.
      if (to && to !== readTarget()) setChatPick(to);
      // No agent named, and the person picked none: the words decide (discuss → ChatGPT, research → Perplexity, a second opinion →
      // DeepSeek). A one-chat pick, never saved; a private chat stays where it is.
      const via = !to && !answerPrivate(hasCrm(text), chatPrivate.current) ? routeBySeat(readable(text).text, readTarget(), targetRows) : null;
      if (via) setChatPick(via);
    }
    // On a seat: "build it" hands the whole conversation to Claude Code at once; "write the prompt" goes to the seat as usual,
    // and its answer then offers "Build with Claude Code".
    const onSeat = readTarget().startsWith("seat:");
    const hand = onSeat && !busy ? handoffIntent(readable(text).text) : null;
    if (hand === "build" && peekThread()) {
      return void carryToClaude(router, lang, chatPrivate.current).then((r) => {
        if (r !== "ok") say(text.trim(), carryLine(r, isAr));
      });
    }
    const done = send(order ? orderMessage(text, order.id) : text, base, route ?? chosen?.id ?? null, over?.card ? { card: over.card } : undefined, { ...(gate ? { gate } : {}), dirs });
    const query = order ? filedQuery("issue", null, text) : null;
    if (query) setFiling({ query, since: new Date().toISOString().slice(0, 10), n: Date.now() });
    if (order) stationRef.current = null;
    if (hand === "write") {
      void Promise.resolve(done).then(() =>
        setMessages((all) => all.map((m, n) => (n === lastRunIndex(all) && m.role === "assistant" && m.text.trim() && !m.error ? { ...m, build: true } : m))),
      );
    }
    return done;
  };
  /** Accept: the plan becomes work. Only this switches to the working route. */
  const accept = async (m: Message) => {
    if (!working) return;
    // A plan that files issues (a work order, a film's issue and orders) is never accepted from a private chat.
    if (privacyStop({ priv: chatCites.current, target: readTarget(), issues: acceptFiles(m.record) })) {
      const line = stopLine("issue", isAr);
      setMessages((all) => [...all, { role: "assistant", text: line, tools: [], live: null, local: true, front: "answer", command: true }]);
      return;
    }
    setRouteId(working.id);
    await leavePlan();
    // The plan block and the panel's picks go to a file first; the accept message names it. An older Rust has no
    // such command: the message is then today's.
    const picks = gear.composedRef.current?.picks ?? {};
    const file =
      m.planBlock || Object.keys(picks).length
        ? await savePlan(JSON.stringify(planFile(m.planBlock, picks))).catch(() => null)
        : null;
    void send(acceptMessage(m.record, file), undefined, working.id);
    const query = filedQuery(m.record, filmRef.current, m.text);
    if (query) setFiling({ query, since: new Date().toISOString().slice(0, 10), n: Date.now() });
  };
  return {
    sendRouted, accept,
  };
}
