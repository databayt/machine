"use client";

// chat — the chat commands, the model pick, and Retry
import { setChatPay } from "./chat-pay";
import { cutBefore } from "./voice-lines-pure";
import { isPolicyOpen } from "./private-pure";
import { type ArgEnv, IMAGE_SEATS, type ModelMatch, type ParsedCommand, type ReplyEnv, availableCommands, buildChoices, reply as commandReply, landing, matchEffort, matchModel, matchRow, parseCommand, parseImage, splitAsk, statusReply } from "./command-pure";
import { KUN, type Target, laneOf, readPick, readTarget, setChatPick, writePick, writeTarget } from "./target-pure";
import type { Message } from "./message";
import type { Selection } from "./model-picker-pure";
import { command as commandCopy, fill as fillText } from "./command-config";
import { doorStatus } from "../door/actions";
import { imageBlockedLine, imageSeat, namedUnready, notReadyLines, targetLabel } from "./ready-pure";
import { refreshReady } from "./use-ready";
import { runState } from "./actions";
import { severalOf } from "./join-pure";
import { note } from "../intent/doing-pure";
import { shortTitle } from "./block-name";
import type { Bag18 } from "./chat-bag";

export function chatCommand(s: Bag18) {
  const {
    messages, markPrivate, cmdData, busy, setMessages, session, task, stageChat, send, isAr, say, ready, newChat, t, pack,
    runAsk, runSeveral, ctx, setSettingsOpen, runImage, chosen, editAt, setFill, fillN,
  } = s;
  /** Runs the last prompt again, in place of the failed answer. */
  const retry = () => {
    const i = messages.findLastIndex((m) => m.role === "user" && !m.local);
    if (i >= 0) {
      const u = messages[i]!;
      if (u.private) markPrivate();
      // A tool's turn (`/blender …`) runs again as the command, so the tool is loaded again.
      const cmd = parseCommand(u.text, cmdData.snap.toolIds);
      if (cmd && !busy) {
        setMessages(cutBefore(messages, i));
        void runCommand(cmd, u.text, cutBefore(messages, i), u.dirs);
        return;
      }
      const again = !session && messages.slice(0, i).every((m) => !!m.front) && !u.answers?.length && !u.declined && !u.card && !u.askAs && !task && !stageChat.current;
      void send(u.text, cutBefore(messages, i), messages[i + 1]?.route ?? null, { answers: u.answers, declined: u.declined, card: u.card, askAs: u.askAs }, { ...(again ? { gate: { source: "typed" as const, mode: "full" as const } } : {}), dirs: u.dirs });
    }
  };

  /** Edit: the last message returns to the box; the next send replaces that turn and its answer (see `sendRouted`). */
  const editLast = () => {
    const i = messages.findLastIndex((m) => m.role === "user" && !m.local);
    if (i < 0 || busy) return;
    editAt.current = i;
    setFill({ text: messages[i]!.text, focus: true, n: ++fillN.current });
  };

  /** "Use Kun" beside Retry: the same message again on Kun, with its folders and private flag; the saved target stays as it was. */
  const sendToKun = () => sendOn(KUN);

  /** The last message again on `target` (the card's "Run it on Claude" names Claude, whatever agent Settings holds). */
  const sendOn = (target: Target) => {
    const i = messages.findLastIndex((m) => m.role === "user" && !m.local);
    if (i < 0 || busy) return;
    const u = messages[i]!;
    if (u.private) markPrivate();
    const again = !session && messages.slice(0, i).every((m) => !!m.front) && !u.answers?.length && !u.declined && !u.card && !u.askAs && !task && !stageChat.current;
    void send(u.text, cutBefore(messages, i), messages[i + 1]?.route ?? null, { answers: u.answers, declined: u.declined, card: u.card, askAs: u.askAs }, { ...(again ? { gate: { source: "typed" as const, mode: "full" as const } } : {}), dirs: u.dirs, target });
  };

  /**
   * What a `/model` match decides, written: saved for new chats (`/model <name>`, the picker's Enter), or for this chat only
   * (`s` in the picker: on top of the saved pick, in memory). `to` is where a Default pick lands (the picker may leave another agent);
   * `effort` is the effort changed with the model (null: back to automatic), undefined when it was not touched.
   */
  const writeModelMatch = (m: ModelMatch, current: Target, chat: boolean, to?: Target, effort?: string | null) => {
    let dest = current;
    if (m.kind === "auto") {
      dest = to ?? m.lane?.target ?? current;
      if (chat) setChatPick(dest, { model: null });
      else {
        if (to && to !== current) writeTarget(to);
        writePick(dest, { model: null });
      }
    } else if (m.kind === "pick") {
      dest = landing(m.choice, current);
      if (chat) setChatPick(dest, m.choice.model ? { model: m.choice.model, label: m.choice.label } : {});
      else {
        if (dest !== current) writeTarget(dest);
        if (m.choice.model) writePick(dest, { model: m.choice.model, label: m.choice.label });
      }
    } else if (m.kind === "free") {
      dest = m.lane.target;
      if (chat) setChatPick(dest, { model: m.model, label: m.model });
      else {
        if (dest !== current) writeTarget(dest);
        writePick(dest, { model: m.model, label: m.model });
      }
    } else return;
    if (effort !== undefined) {
      if (chat) setChatPick(dest, { effort });
      else writePick(dest, { effort });
    }
  };
  /** The model picker's save: the same writes and the same reply as `/model <name>`, one short line. */
  const applyModelPick = async (sel: Selection, chat: boolean) => {
    const current = readTarget();
    const run = await runState().catch(() => null);
    const env: ReplyEnv = { isAr, lanes: cmdData.snap.lanes, rows: cmdData.snap.rows, current, pick: readPick(current), run };
    writeModelMatch(sel.match, current, chat, sel.match.kind === "auto" ? sel.target : undefined, sel.effort);
    say("/model", commandReply.model(env, "", sel.match, { chat, effort: sel.effort }));
  };
  /** The chat commands. Each reads what it needs through the existing actions; none runs a model except the tool commands and `/ask`. */
  const runCommand = async (cmd: ParsedCommand, typed: string, before?: Message[], dirs: string[] = []) => {
    note("action", `/${cmd.name}`);
    const withModels = cmd.name === "model" || cmd.name === "effort";
    const snap = await cmdData.load(withModels);
    const current = readTarget();
    const door = cmd.name === "status" ? await doorStatus().catch(() => null) : null;
    const run = cmd.name === "status" || withModels || cmd.name === "agent" ? await runState() : null;
    // /status is where the targets that are not ready are listed: asked again for this (fresh), not answered from memory.
    const readyNow = cmd.name === "status" ? await refreshReady(true) : ready;
    const base: ArgEnv = { isAr, lanes: snap.lanes, rows: snap.rows, current };
    const env: ReplyEnv = { ...base, pick: readPick(current), run };
    switch (cmd.name) {
      case "help":
        return say(typed, commandReply.help(isAr, snap.toolIds));
      case "new":
        return newChat();
      case "free":
        if (!isPolicyOpen() && messages.some((m) => m.private)) return say(typed, t(commandCopy.freePrivate));
        // A department whose work is private runs on Claude only: saying yes here would be refused at the next message.
        if (pack?.data !== "own") return say(typed, t(commandCopy.freeDept));
        setChatPay("free");
        return say(typed, t(commandCopy.freeOn));
      case "paid":
        setChatPay("paid");
        return say(typed, t(commandCopy.paidOn));
      case "status":
        return say(
          typed,
          statusReply({ isAr, current, pick: env.pick, rows: snap.rows, installed: snap.installed, seats: snap.seats, tools: snap.tools, run, lanes: snap.lanes, door, notReady: notReadyLines(readyNow, targetLabel, isAr) }),
        );
      case "model": {
        const m = matchModel(cmd.arg, snap.lanes, buildChoices(snap.lanes));
        if (m.kind === "unknown" || m.kind === "bad") {
          const why = namedUnready("model", cmd.arg, snap.hidden, ready, isAr);
          if (why) return say(typed, why);
        }
        // A pick sets the target and its model; a name that is unclear, unknown or refused changes nothing.
        writeModelMatch(m, current, false);
        return say(typed, commandReply.model(env, cmd.arg, m));
      }
      case "effort": {
        const lane = snap.lanes.find((l) => l.target === current);
        const m = matchEffort(cmd.arg, lane?.efforts ?? []);
        if (m.kind === "auto") writePick(current, { effort: null });
        else if (m.kind === "pick") writePick(current, { effort: m.effort });
        return say(typed, commandReply.effort(env, cmd.arg, m));
      }
      case "agent": {
        if (!cmd.arg) return say(typed, commandReply.agent(env, "", null));
        const m = matchRow(cmd.arg, snap.rows);
        if (m.kind === "unknown") {
          const why = namedUnready("agent", cmd.arg, snap.hidden, ready, isAr);
          if (why) return say(typed, why);
        }
        if (m.kind === "pick" && m.row.target !== current) setChatPick(m.row.target);
        return say(typed, commandReply.agent(env, cmd.arg, m));
      }
      case "ask": {
        const list = commandReply.agent(env, "", null).split("\n").slice(1).join("\n");
        if (!cmd.arg) return say(typed, `${commandReply.usage(isAr, availableCommands(snap.toolIds).find((c) => c.name === "ask")!)}\n${list}`);
        const several = severalOf(cmd.arg, snap.rows);
        if (several) return several.prompt ? void runSeveral(typed, several) : say(typed, fillText(t(commandCopy.askNoPrompt), { name: several.targets.map((x) => x.name).join(isAr ? "، " : ", ") }));
        const sp = splitAsk(cmd.arg, snap.rows);
        if (!sp.row) return say(typed, namedUnready("ask", cmd.arg, snap.hidden, ready, isAr) ?? `${fillText(t(commandCopy.askUnknown), { q: sp.word })}\n${list}`);
        if (!sp.prompt) return say(typed, fillText(t(commandCopy.askNoPrompt), { name: sp.row.name }));
        return void runAsk(typed, sp.row, sp.prompt, dirs);
      }
      case "video": {
        // The Video department and its film strip: the department's settings panel. Nothing is said when it opens.
        const ok = ctx.dept === "video" || (await ctx.chooseDept("video"));
        if (!ok) return say(typed, t(commandCopy.videoGone));
        setSettingsOpen(true);
        return;
      }
      case "image": {
        const spec = parseImage(cmd.arg);
        if (!spec.prompt) return say(typed, t(commandCopy.imageHelp));
        // A seat that is not ready is never used: the default is the first ready one, and a seat named that is not says why.
        const pickedSeat = imageSeat(spec.seat, ready, IMAGE_SEATS);
        if (pickedSeat.blocked) return say(typed, imageBlockedLine(pickedSeat.blocked.seat, pickedSeat.blocked.reason, isAr));
        return void runImage(typed, { ...spec, seat: pickedSeat.seat });
      }
      case "blender":
      case "filmcraft": {
        if (!cmd.arg) return say(typed, t(cmd.name === "blender" ? commandCopy.toolHelpBlender : commandCopy.toolHelpFilmcraft));
        // An ordinary turn of this chat, on Claude with the tool's server loaded. The bubble keeps what was typed.
        const brief = cmd.arg;
        const askAs = cmd.name === "blender" ? `/blender ${brief}` : `/edit ${brief} (use FilmCraft)`;
        void send(typed, before, chosen?.id ?? null, undefined, {
          askAs,
          tool: cmd.name,
          dirs,
          target: laneOf(current) === "claude" ? current : KUN,
          title: shortTitle(brief, ctx.block || null),
        });
        return;
      }
    }
  };
  return {
    retry, editLast, sendToKun, sendOn, writeModelMatch, applyModelPick, runCommand,
  };
}
