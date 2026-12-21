"use client";

// chat — the line under the box, the gear's round button, the model picker and the props both composers share
import { Composer } from "./composer";
import { ContextLine } from "./context";
import type { MenuPlacement } from "./slash";
import { ModelPicker } from "./model-picker";
import { LongAsk, RunExtras } from "./run-extras";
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
  | "onCommandOpen" | "onPickFormula" | "onAttachVideo" | "plus" | "plusExtras" | "onOpenSource" | "chip" | "spell" | "voice" | "block"
  | "onFocusHere" | "autoFocus" | "queue" | "mentionModels" | "sessionId" | "history"
>;

export function chatPanels(s: Bag21) {
  const {
    lang, ctx, health, send, working, busy, onStageRef, setSettingsOpen, filmRef, openStage, gear, settingsOpen,
    toggleSettings, isAr, startGear, draftComposed, messages, cmdData, target, pickNow, privChat, applyModelPick,
    loadCommandModels, submitText, canSend, stopJob, fill, routes, refineText, ghost, onDraft, probe, acceptChip,
    dismissChip, skillMatches, slashEntries, commandArgs, onCommandOpen, pickFormula, attachVideo, refineChip,
    liveProps, queue, session, task, stageChat, say, setFill, fillN, pack,
  } = s;
  const contextLine = (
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
  /** The plan this chat runs on, and Long: in the + menu, and under the box once changed. Not in a task's chat (it has Go long) or a film stage's. */
  const shown = task || stageChat.current ? null : privChat;
  const extrasProps = { isAr, priv: !!shown, repo: ctx.repo || null };
  /** The props both composers take (the home's and the chat's), built once. */
  const composerBase: ComposerBase = {
    settings: settingsProp,
    lang,
    onSend: (text, source, dirs) => void submitText(text, source, dirs),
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
    plusExtras: shown === null ? undefined : (close) => <RunExtras {...extrasProps} menu={{ close }} />,
    onOpenSource: gear.openSource,
    chip: refineChip,
    // "@opus" in a message, "@session" without the chat itself, and ArrowUp recall of this chat's own prompts.
    mentionModels: modelMentions(cmdData.snap.lanes, privChat),
    sessionId: session ?? null,
    history: userPrompts(messages),
    ...liveProps,
    autoFocus: true,
  };
  const runExtras = shown === null ? null : <RunExtras {...extrasProps} />;
  const longAsk = shown === null ? null : (
    <LongAsk isAr={isAr} priv={shown} own={pack?.data === "private"} say={say} restore={(text) => setFill({ text, focus: true, n: ++fillN.current })} />
  );
  return {
    runExtras, longAsk, contextLine, settingsProp, firstUserText, firstAnswerIndex, modelPicker, composerBase,
  };
}
