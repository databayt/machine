"use client";

// chat — what Enter does: the privacy stop, commands, the draft's refine, the gate, and the wizard's answers
import { type Answered, DECLINED_MESSAGE, answersMessage } from "./ask-pure";
import type { GateSource } from "../gate/types";
import { type ParsedCommand, parseCommand, splitAsk } from "./command-pure";
import { type PrivacyStop, hasCrm, privacyStop, readable, wantsIssue } from "./private-pure";
import { chatLong, goalStop, holdGoal } from "./chat-long";
import { copy } from "./config";
import { extras } from "./run-extras-config";
import { fileRefine } from "../social/send-refine";
import { getRefineTarget, routeRefine } from "../social/refine-target";
import { planControl } from "../gabriel/control";
import { plansOnly } from "../front/door-pure";
import { controlOf } from "../gabriel/control-pure";
import { askedSeveral } from "./join-pure";
import { opensWithSlash } from "./permission-pure";
import { readRequest } from "./read-request";
import { readTarget } from "./target-pure";
import { copy as socialCopy } from "../social/config";
import { splitReferences } from "./attach";
import { stationFocus } from "./focus";
import { stopLine } from "./chat-local";
import { usableMatch } from "./options";
import type { Bag19d } from "./chat-bag";

type Picks = Bag19d["hintState"]["current"]["picks"];
const LONG_STOP = { private: extras.stopPrivate, repo: extras.stopRepo, long: extras.stopLong, empty: extras.stopEmpty };

export function chatSubmit(s: Bag19d) {
  const {
    chatCites, cmdData, stationRef, starter, t, ctx, isAr, say, setFill, fillN, busy, runCommand, runSeveral, hintState,
    stageChat, messages, askStage, focusRef, startRequest, sendRouted, draft, lastTurn, chosen, send, editAt, queue, task, chatRepo,
    doorTakes, doorTalk, atDoor, doorAnswer, doorClose, flags,
  } = s;
  /**
   * Enter: in a new chat, a sentence the switch matches fills the box with the formula (the next Enter sends it);
   * anything else, a filled formula and any reply in a running chat send.
   */
  /** Whether a typed message may be sent in this chat (null) or stops first; `cmd` is the chat command it starts, when it does. */
  const privateStopFor = (text: string, cmd: ParsedCommand | null, withCrm = false): PrivacyStop => {
    const priv = withCrm || hasCrm(text) || chatCites.current; // the fact: privacyStop knows what the data policy opens
    if (!priv) return null;
    const askTarget = cmd?.name === "ask" ? (splitAsk(cmd.arg, cmdData.snap.rows).row?.target ?? null) : null;
    const command = cmd?.name === "ask" ? "ask" : cmd?.name === "image" ? "image" : cmd?.name === "blender" || cmd?.name === "filmcraft" ? "tool" : null;
    return privacyStop({ priv, command: cmd && !command ? "tool" : command, askTarget, target: readTarget(), issues: !cmd && wantsIssue(text, stationRef.current?.record) });
  };
  /** The composer's check before it clears the box: a sentence when the send must stop. */
  const canSend = (text: string, withCrm: boolean): string | null => {
    // A request is starting (its card, fill, questions or run): nothing else is sent, and the words stay in the box.
    if (starter.starting) return t(copy.startWait);
    // A draft is attached ("Change with Kun"): words too short or too long for the refine stay in the box, with the reason.
    if (routeRefine(text, getRefineTarget(), ctx.dept).kind === "short" && !parseCommand(text, cmdData.snap.toolIds)) return t(socialCopy.refineShort);
    const stop = privateStopFor(text, parseCommand(text, cmdData.snap.toolIds), withCrm);
    return stop ? stopLine(stop, isAr) : null;
  };
  /** The attached draft's change request: filed as the draft's next turn, one short line in the chat; on failure the words return to the box. */
  const sendRefine = async (text: string, body: { parentId: string; instruction: string } | null) => {
    const why = body ? await fileRefine(body) : t(socialCopy.refineShort);
    if (!why) return say(text.trim(), t(socialCopy.refineLine));
    say("", t(socialCopy.refineFailed).replace("{why}", why));
    setFill({ text, focus: true, n: ++fillN.current });
  };
  const submitText = async (text: string, source: GateSource = "typed", dirs: string[] = [], talked = false) => {
    // A turn is running: the message waits in the chat's queue and goes when the turn ends well.
    if (busy) return queue.add(text, source, dirs);
    // A chat command is answered here, before the stage chat, the formula match, the gate and the front layer: no model runs.
    // Anything else that starts with a slash goes on exactly as before (skills keep working).
    const cmd = parseCommand(text, cmdData.snap.toolIds);
    // A private chat (a CRM record in it) stops here, before a target moves or a run starts; the words stay in the turn.
    const stop = privateStopFor(text, cmd);
    if (stop && !busy) return say(text.trim(), stopLine(stop, isAr));
    if (cmd && !busy) editAt.current = null;
    if (cmd && !busy) return void runCommand(cmd, text.trim(), undefined, dirs);
    // "Ask Codex and opencode whether …": all of them, then one answer.
    const several = flags.current.oneRequest && !busy ? askedSeveral(text, cmdData.snap.rows) : null;
    if (several) return void runSeveral(text.trim(), several);
    // What was picked from the options goes with this message; the box is emptied right after, which starts the next one clean.
    const picks = hintState.current.picks;
    // A plan runs: "how is it going?", "stop" and "change step 3" are answered from its own state, with no model.
    const plan = controlOf(text) && !task ? await planControl(text, isAr) : null;
    if (plan) return say(text.trim(), plan);
    // A draft is attached: this message is the change asked of Kun, never the agent's.
    const toKun = routeRefine(text, getRefineTarget(), ctx.dept);
    if (toKun.kind !== "agent" && !busy) return void sendRefine(text, toKun.kind === "refine" ? toKun.body : null);
    // Long is on: the words are held as a goal, and nothing starts until the person says yes under the box (run-extras.tsx). Before the
    // formula match, which would start a run by itself.
    if (chatLong().on && !task && !stageChat.current && !stationRef.current) {
      const refs = splitReferences(text);
      const goal = (refs?.body ?? text).trim();
      const repo = (chatRepo.current ?? ctx.repo) || null;
      const no = goalStop(goal, repo, hasCrm(text) || chatCites.current);
      if (no || !repo) return say(goal, t(LONG_STOP[no ?? "repo"]));
      return holdGoal({ goal, repo, dept: ctx.dept, left: !!refs });
    }
    // A first typed reply in a stage chat opens that stage's discussion (the agent has not been told the stage yet).
    const sc = stageChat.current;
    if (sc && !busy && !messages.some((m) => m.role === "assistant" && !m.local)) return void askStage(sc.film, sc.stage, text, sc.fallback);
    // The door talks first; what it passes on takes the way below.
    // What a live conversation hands over was talked through already.
    if (!talked && doorTakes(text, source, dirs)) return void doorTalk(text, source, picks, (small) => void onward(text, source, dirs, picks, small));
    return onward(text, source, dirs, picks);
  };
  /** The formula the words match, else the gate and the agent. */
  const onward = async (text: string, source: GateSource, dirs: string[], picks: Picks, small = false) => {
    if (!busy && !opensWithSlash(text) && messages.every((m) => m.command || m.door || (m.local && m.front === "answer")) && !stationRef.current) {
      const m = await readRequest(flags.current.oneRequest, { dept: ctx.dept, text: readable(text).text, source, repo: ctx.repo || null, focus: stationFocus(focusRef.current) });
      if (usableMatch(m) && !(small && plansOnly(m.id))) {
        const sp = splitReferences(text);
        // No second Enter: the match starts (the card, the questions for what is missing, the run). If the fill fails, the
        // person's own words go as they always did.
        startRequest({
          dept: m.dept || ctx.dept,
          formula: m.id,
          set: m.set ?? {},
          sentence: (sp?.body ?? text).trim(),
          from: "typed",
          refs: sp?.block,
          dirs,
          source,
          picks,
          words: readable(sp?.body ?? text).text.trim(),
          fallback: () => void sendRouted(text, source, picks, dirs),
          refused: () => setFill({ text, focus: true, n: ++fillN.current }),
        });
        return;
      }
    }
    void sendRouted(text, source, picks, dirs);
  };
  // A queued message goes the way a typed one does (commands, the gate and the routes), once its turn comes.
  queue.dispatch.current = (item) => void submitText(item.text, item.source, item.dirs);
  /** A held work order's Submit: clear the box, or put the caret in it to ask for the summary line. */
  const afterSubmit = () => setFill({ text: "", focus: false, n: ++fillN.current });
  const askSummary = () => setFill({ text: draft.current, focus: true, n: ++fillN.current });
  /** The question card docks in the composer's slot while the last turn is asking. */
  const openQuestions = lastTurn?.role === "assistant" && !!lastTurn.asked && !busy && !lastTurn.streaming ? lastTurn.asked : null;
  /** The route the wizard's reply runs on: the turn that asked (the plan route), so the session carries on. */
  const asking = lastTurn?.route ?? chosen?.id ?? null;
  /** Submit: the answers go back into the same session at once. */
  const answerWizard = (items: Answered[]) => (atDoor ? doorAnswer(items) : void send(answersMessage(items), undefined, asking, { answers: items }));
  /** Cancel / Esc: the run is told to go on with sensible defaults; at the door the question only closes. */
  const declineWizard = () => (atDoor ? doorClose() : void send(DECLINED_MESSAGE, undefined, asking, { declined: true }));
  return {
    privateStopFor, canSend, sendRefine, submitText, afterSubmit, askSummary, openQuestions, asking, answerWizard,
    declineWizard,
  };
}
