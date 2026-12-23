"use client";

// chat — the line under the box, the gear's round button, the model picker and the props both composers share
import { Composer } from "./composer";
import { ContextLine } from "./context";
import type { MenuPlacement } from "./slash";
import { ModelPicker } from "./model-picker";
import { ModeLine } from "./mode-line";
import { onClaudeLane } from "./native-pure";
import { cycleMode } from "./permission-mode";
import { LongAsk } from "./run-extras";
import { readPick } from "./target-pure";
import { modelMentions } from "./model-mention-pure";
import { userPrompts } from "./recall-pure";
import type { Bag21 } from "./chat-bag";
import type { ComponentProps } from "react";

/** What the home's composer and the chat's composer share; each adds its own few props. */
type ComposerBase = Pick<
  ComponentProps<typeof Composer>,
  | "settings" | "lang" | "onSend" | "canSend" | "onStop" | "busy" | "fill" | "repo" | "onRefine" | "ghost" | "onDraft" | "onProbe"
  | "onAcceptChip" | "onDismissChip" | "skillMatches" | "slashEntries" | "commandTools" | "commandArgs" | "modelPicker"
  | "onCommandOpen" | "onPickFormula" | "onAttachVideo" | "plus" | "onCycleMode" | "onOpenSource" | "chip" | "spell" | "voice" | "block"
  | "onFocusHere" | "autoFocus" | "queue" | "mentionModels" | "sessionId" | "history"
>;

export function chatPanels(s: Bag21) {
  const {
    lang, ctx, health, send, working, busy, onStageRef, setSettingsOpen, filmRef, openStage, gear, settingsOpen,
    toggleSettings, isAr, startGear, draftComposed, messages, cmdData, target, pickNow, privChat, citesChat, applyModelPick,
    longest, loadCommandModels, submitText, canSend, stopJob, fill, routes, refineText, ghost, onDraft, probe, acceptChip,
    dismissChip, skillMatches, slashEntries, commandArgs, onCommandOpen, pickFormula, attachVideo, refineChip,
    liveProps, queue, session, task, stageChat, say, setFill, fillN, pack,
  } = s;
  /** Free and Long are not for a task's chat (it has Go long) or a film stage's. Free follows /free's own rule: a department whose work is ours to share. */
  const shown = task || stageChat.current ? null : privChat;
  const onCycleMode = () => void cycleMode({ free: shown === false && pack?.data === "own", long: shown === false && !citesChat });
  const contextLine = (
    <div className="flex flex-wrap items-center">
    <ContextLine
      lang={lang}
      profile={ctx.profile}
      dept={ctx.dept}
      onDept={ctx.chooseDept}
      repos={ctx.repos}
      local={ctx.local}
      repo={ctx.repo}
      onRepo={ctx.setRepo}
      health={health}
      onAsk={(p) => void send(p, undefined, working?.id ?? null)}
      disabled={busy}
    />
    {onClaudeLane(target) && <div className="mt-2 flex min-w-0 items-center"><ModeLine isAr={isAr} lang={lang} repo={ctx.repo || null} onCycle={onCycleMode} /></div>}
    </div>
  );

  // A stage card of the film strip: the chat shows that stage (the gear above reaches this through its ref).
  onStageRef.current = (name) => {
    setSettingsOpen(false)
    if (filmRef.current) void openStage(filmRef.current, name)
  }
  /** With a composed request the round button sends it, in any department. */
  const settingsProp = gear.available
    ? {
        available: true,
        open: settingsOpen,
        onToggle: toggleSettings,
        panel: gear.panel,
        composed: gear.composed?.formula ? { sentence: (isAr ? gear.composed.sentence.ar : gear.composed.sentence.en) || gear.composed.formula } : null,
        onStart: () => startGear(false),
        progress: gear.enough.progress,
        onDraftComposed: draftComposed,
      }
    : undefined

  /** The chat's first message and the answer to it: a split plan is about the first and sits under the second. */
  const firstUserText = messages.find((x) => x.role === "user" && !x.local && !x.front)?.text.trim() ?? "";
  const firstAnswerIndex = messages.findIndex((x) => x.role === "assistant" && !x.local && !x.front);

  /** The picker a bare `/model` opens in place of the menu (under the box); reads the lanes that are ready, saves like `/model <name>`. */
  const modelPicker = (p: { onClose: () => void; placement: MenuPlacement }) => (
    <ModelPicker
      isAr={isAr}
      lanes={cmdData.snap.lanes}
      current={target}
      pick={pickNow}
      privateChat={privChat}
      effortOf={(x) => readPick(x)?.effort ?? null}
      placement={p.placement}
      onSave={(sel, chat) => void applyModelPick(sel, chat)}
      onClose={p.onClose}
      onOpen={() => void loadCommandModels(true)}
    />
  );
  /** The props both composers take (the home's and the chat's), built once. */
  const composerBase: ComposerBase = {
    settings: settingsProp,
    lang,
    onSend: (text, source, dirs, talked) => {
      longest.current = ""; // a sent message empties the box too: it is not an attempt left behind
      void submitText(text, source, dirs, talked);
    },
    canSend,
    onStop: stopJob,
    busy,
    queue: { rows: queue.rows, paused: queue.paused, onSendNow: queue.sendNow, onEdit: queue.editRow, onRemove: queue.drop, onResume: queue.resume },
    fill,
    repo: ctx.repo,
    onRefine: routes.length ? refineText : undefined,
    ghost,
    onDraft,
    onProbe: probe,
    onAcceptChip: acceptChip,
    onDismissChip: dismissChip,
    skillMatches,
    slashEntries,
    commandTools: cmdData.snap.toolIds,
    commandArgs,
    modelPicker,
    onCommandOpen,
    onPickFormula: pickFormula,
    onAttachVideo: (p) => void attachVideo(p),
    plus: gear.plus,
    onCycleMode,
    onOpenSource: gear.openSource,
    chip: refineChip,
    // "@opus" in a message, "@session" without the chat itself, and ArrowUp recall of this chat's own prompts.
    mentionModels: modelMentions(cmdData.snap.lanes, privChat),
    sessionId: session ?? null,
    history: userPrompts(messages),
    ...liveProps,
    autoFocus: true,
  };
  const longAsk = shown === null ? null : (
    <LongAsk isAr={isAr} priv={shown || citesChat} own={pack?.records === "private"} say={say} restore={(text) => setFill({ text, focus: true, n: ++fillN.current })} />
  );
  return {
    longAsk, contextLine, settingsProp, firstUserText, firstAnswerIndex, modelPicker, composerBase,
  };
}
