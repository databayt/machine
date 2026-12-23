"use client";

// chat — the door (machine#311): a new chat's first words get a quick guess, a short reply and at most three questions; then the
// agreed request goes to its formula, to a plan, or to Claude. Off by a setting, and whatever fails sends the message as before.
import { flushSync } from "react-dom";
import type { Answered, AskQuestion } from "./ask-pure";
import type { IntentPick } from "../intent/types";
import { type DoorState, DOOR_TEXT_MAX, agreed, agreedNote, askedOf, decide, heldOf, lineWords, saidOf, wordsOf } from "../front/door-pure";
import type { GateSource } from "../gate/types";
import type { Message } from "./message";
import { KUN, readTarget } from "./target-pure";
import { copy } from "./config";
import { departmentNamed } from "./repos";
import { doorTalk } from "../front/door";
import { hasCrm } from "./private-pure";
import { isFresh } from "../front/flow";
import { packInfo } from "../pack/actions";
import { readRequest } from "./read-request";
import { opensWithSlash } from "./permission-pure";
import { splitReferences } from "./attach";
import { stationFocus } from "./focus";
import { usableMatch } from "./options";
import type { Bag19 } from "./chat-bag";

const user = (text: string, answers?: Answered[]): Message => ({ role: "user", text, tools: [], live: null, local: true, front: "answer", ...(answers ? { answers } : {}) });

export function chatDoor(s: Bag19) {
  const {
    flags, busy, starter, messages, session, task, stageChat, stationRef, editAt, chatPrivate, frontSkip, setJobId, setMessages, setFill, fillN,
    patchLast, scrollToBottom, stoppedRef, messagesRef, ctx, focusRef, isAr, t, startRequest, sendRouted,
  } = s;

  /** Whether this message is the door's: a new chat's words to Kun, with nothing attached and nothing private. */
  const takes = (text: string, source: GateSource, dirs: readonly string[]): boolean =>
    flags.current.door && (source === "typed" || flags.current.oneRequest) && !busy && isFresh(messages, session) && readTarget() === KUN &&
    !task && !stageChat.current && !stationRef.current && editAt.current === null && !chatPrivate.current &&
    !dirs.length && !opensWithSlash(text) && !splitReferences(text) && !hasCrm(text) && text.length <= DOOR_TEXT_MAX && frontSkip.current !== text.trim();

  const formulaFor = (text: string, dept: string = ctx.dept) => readRequest(flags.current.oneRequest, { dept, text, source: "typed", repo: ctx.repo || null, focus: stationFocus(focusRef.current) });
  const ownData = async (dept: string | null): Promise<boolean> => (await packInfo(dept ?? ctx.dept).catch(() => null))?.data === "own";

  /** The agreed request starts. `turns` is the chat up to and with the person's last words. */
  const go = async (state: DoorState, turns: Message[], picks: IntentPick[]) => {
    const words = wordsOf(turns);
    const asked = askedOf(turns) > 0;
    const first = words[0] ?? state.goal;
    // The first words name the formula; everything said since fills it.
    const own = await formulaFor(first);
    // A film that nothing more exact fits goes to the film line, which is its plan already.
    const line = usableMatch(own) ? null : lineWords(state.dept, words);
    const found = line && state.dept ? await formulaFor(line, state.dept) : own;
    const named = line ? { ...found, dept: found.dept ?? state.dept } : own;
    const full = !line && asked && usableMatch(named) ? await formulaFor(words.join("\n")) : named;
    // The chat as the work will find it: nothing running. Flushed, because the starter reads the live state.
    const rest = (all: Message[]) => flushSync(() => { setMessages(all); setJobId(null); });
    if (usableMatch(named)) {
      rest(asked ? turns : turns.slice(0, -1));
      return startRequest({
        dept: named.dept || ctx.dept, formula: named.id, set: { ...named.set, ...(full.id === named.id ? full.set : {}) }, sentence: state.goal, from: "typed", source: state.voice ? "voice" : "typed",
        // Three questions were enough: the formula asks nothing more.
        ...(asked ? { refs: agreedNote(state, words), quiet: true } : {}),
        picks, words: words.join("\n"),
        fallback: () => route(state, turns, picks, asked ? agreed(state, words) : first, asked),
        refused: () => setFill({ text: asked ? agreed(state, words) : first, focus: true, n: ++fillN.current }),
      });
    }
    const text = asked ? agreed(state, words) : first;
    if (await ownData(state.dept)) {
      const ask = agreed(state, words);
      return rest([...turns, { role: "assistant", text: state.goal, tools: [], live: null, local: true, front: "split", door: { ...state, question: "", ask } }]);
    }
    rest(turns);
    route(state, turns, picks, text, asked);
  };
  /** To Claude, through the gate; the front layer does not read it a second time. */
  const route = (state: DoorState, turns: Message[], picks: IntentPick[], text: string, asked: boolean) => {
    frontSkip.current = text.trim();
    void sendRouted(text, state.voice ? "voice" : "typed", picks, [], undefined, asked ? { base: turns, card: { sentence: state.goal } } : { base: turns.slice(0, -1) });
  };

  /** One turn at the door. `pass` sends the words the way they went before the door existed. */
  const talk = async (text: string, source: GateSource, picks: IntentPick[], pass: (small: boolean) => void, answers?: Answered[]) => {
    const words = text.trim();
    const id = crypto.randomUUID();
    const held = heldOf(messages);
    const asked = askedOf(messages);
    // One spoken turn makes the request a spoken one: the ledger learns what dictation hears.
    const voice = source === "voice" || !!held?.voice;
    const turns = [...messages, user(words, answers)];
    setJobId(id);
    setFill(null);
    setMessages([...turns, { role: "assistant", text: "", tools: [], live: null, streaming: true, local: true, front: "answer" }]);
    requestAnimationFrame(() => scrollToBottom());
    let waiting = true;
    // The local guess, shown before any model has answered.
    if (!held)
      void formulaFor(words).then((m) => {
        const d = waiting && m.dept && usableMatch(m) ? departmentNamed(ctx.profile, m.dept) : undefined;
        if (d) patchLast((x) => ({ ...x, text: t(copy.doorGuess).replace("{dept}", isAr ? d.title_ar || d.title : d.title) }));
      });
    // Customers' and people's work: Haiku reads the first message only (7 Dec decision); later answers are added here.
    const local = !!held && !(await ownData(held.dept));
    const reply = local ? null : await doorTalk(words, saidOf(messages), asked);
    waiting = false;
    if (stoppedRef.current.delete(id)) {
      // Stopped, or the chat was left: the words go back to the box, unless another chat is on the screen.
      setJobId(null);
      if (messagesRef.current.length !== turns.length + 1) return;
      setMessages(messages);
      if (!answers) setFill({ text: words, focus: true, n: ++fillN.current });
      return;
    }
    const next = reply ? decide(reply, held, asked) : { kind: "go" as const, state: held! };
    if (next.kind !== "pass" && voice) next.state.voice = true;
    if (next.kind === "pass") {
      flushSync(() => { setMessages(messages); setJobId(null); });
      if (next.skip) frontSkip.current = words;
      return pass(!!next.small);
    }
    if (next.kind === "go") return go(next.state, turns, picks);
    const said = reply?.ok ? reply.talk : null;
    const card: AskQuestion[] | null =
      next.state.question && said && said.options.length >= 2
        ? [{ question: next.state.question, header: t(copy.doorQuestion), multiSelect: false, options: said.options.map((label) => ({ label, description: "" })) }]
        : null;
    // With no options to press, the question is part of the text and the box stays open.
    patchLast((m) => ({ ...m, streaming: false, door: next.state, asked: card, text: [said?.say, card ? "" : next.state.question].filter(Boolean).join("\n\n") }));
    setJobId(null);
  };

  /** The door's question is on the screen: the last turn is its own. */
  const last = messages.at(-1);
  const atDoor = !!last?.door && !!last.asked && last.front === "answer" && isFresh(messages, session);
  const doorAnswer = (items: Answered[]) => {
    const words = items.map((a) => a.answer).join(", ");
    void talk(words, "typed", [], () => void sendRouted(words), items);
  };
  /** "Just start": no call, the work begins from what is known. */
  const doorStart = () => {
    const held = heldOf(messages);
    if (!held || busy) return;
    // The card closes at once: the match and the pack are read after it.
    const turns = messages.map((m) => (m.door ? { ...m, asked: null } : m));
    setMessages(turns);
    void go(held, turns, []);
  };
  /** ✕: the card closes, the question stays in the text and the box opens for the person's own words. */
  const doorClose = () => patchLast((m) => ({ ...m, asked: null, text: [m.text, m.door?.question].filter(Boolean).join("\n\n") }));
  return { doorTakes: takes, doorTalk: talk, atDoor, doorAnswer, doorStart, doorClose };
}
