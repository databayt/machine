"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { whenIdle } from "@/lib/idle";
import { ArrowDownIcon, InfoIcon, RotateCcwIcon } from "lucide-react";
import type { Locale } from "@/components/local/config";
import type { Event } from "../driver/types";
import { board as loadBoard, fill as fillFormula, formulas as loadFormulas, loadBoardAll, matchText, packInfo, runQuick, stationLog, stationStage } from "../pack/actions";
import type { Board, BoardSprint, FormulaMeta, Match, PackInfo, Route } from "../pack/types";
import type { CatalogItem } from "../catalog/types";
import { loadCatalog } from "../menu/data";
import { routePreview } from "../route/actions";
import { CHAT_DELETED_EVENT, NEW_CHAT_EVENT } from "../menu/config";
import { useReadAloud } from "../menu/use-read-aloud";
import { getSession } from "../sessions/actions";
import { OpenInMachine, useInMachine } from "../shell/content";
import { storedLang, swapLocale } from "../shell/lang";
import { speak } from "../voice/actions";
import { brainFallbackState } from "../brain/actions";
import { gateCategories, gateFinish, gatePacks, gatePool, gateVocab, prepare, speakReplyIfAvailable } from "../gate/actions";
import { complete, topPrompts } from "../gate/pool-pure";
import type { CategoryFile, GatePack, Vocab } from "../gate/types";
import { intentOptions, intentQuestions, intentRead } from "../intent/actions";
import { EMPTY_HINT_STATE, type HintState, readHint } from "../intent/hint";
import type { IntentControl, IntentHint, IntentPick, IntentView } from "../intent/types";
import { speakSummary } from "../gate/pure";
import type { GateSource, Outcome, PoolEntry } from "../gate/types";
import { splitReferences } from "./attach";
import { acceptMessage, FILE_AGAIN, filedQuery, orderMessage, showAccept, workingRoute } from "./accept";
import { hideBlocks, parseTurn, planFile, specFile } from "./block-pure";
import { ask, refine, runState, stop } from "./actions";
import { busImage, busStop, doorStatus, onBusResult } from "../door/actions";
import { Pictures } from "./pictures";
import { localRefs, mergeDirs } from "./mention-pure";
import { acceptFiles, answerPrivate, hasCrm, privacyStop, readable, restoreCrm, wantsIssue, type PrivacyStop } from "./private-pure";
import { mentionCopy } from "./mention-config";
import { busView, isMine, rememberJob, validBusResult } from "./bus-result-pure";
import { splitNote } from "./activity-pure";
import { type Answered, DECLINED_MESSAGE, answersMessage, isAnswersMessage, parseAnswers } from "./ask-pure";
import type { Message } from "./message";
import { useSuggest } from "./use-suggest";
import { type Family, familyOf } from "./model-pure";
import { Composer, type Fill } from "./composer";
import { ChatLoading } from "./loading";
import { useGear } from "../gear/content";
import { copy as socialCopy } from "../social/config";
import { fileRefine } from "../social/send-refine";
import { getRefineTarget, routeRefine, setRefineTarget, useRefineTarget } from "../social/refine-target";
import { filmData, lockStage, savePlan } from "../production/actions";
import { fillSlots, stageFormula } from "../production/pure";
import { type StageView, parseStage, splitAnswers, stageFromStatus, stageSessionKey } from "./stage-pure";
import { startsFolded } from "./clamp-pure";
import { detectBlock, shortTitle } from "./block-name";
import { ContextLine, useWorkingContext } from "./context";
import { copy as gabrielCopy } from "../gabriel/config";
import { planWorthy } from "../gabriel/pure";
import { KUN, clearChatPick, laneOf, type Target, mentionTarget, readPick, readTarget, setChatPick, writePick, writeTarget } from "./target-pure";
import { ModelPicker } from "./model-picker";
import type { Selection } from "./model-picker-pure";
import type { MenuPlacement } from "./slash";
import { addBusAnswer, attachBusAnswers, formatHandoff, type BusAnswer } from "./bus-pure";
import { type ArgEnv, type CommandName, type ModelMatch, type ParsedCommand, type ReplyEnv, availableCommands, buildChoices, commandEntries, completeArgs, hiddenByCommand, landing, matchEffort, matchModel, matchRow, parseCommand, reply as commandReply, parseImage, splitAsk, statusReply, IMAGE_SEATS } from "./command-pure";
import { command as commandCopy, fill as fillText } from "./command-config";
import { useCommandData } from "./use-command-data";
import { useTargetRows } from "./use-target-rows";
import { imageBlockedLine, imageSeat, namedUnready, notReadyLines, plainFailure, targetLabel } from "./ready-pure";
import { refreshReady, useReady } from "./use-ready";
import { copy, greeting, tr } from "./config";
import { type Chip, type SlashEntry, chipFacts, matchSkills, packIds, routeChip } from "./keywords";
import { type Focus, focusIssue, refineFocus, stationFocus } from "./focus";
import { type HomeOption, intentRows, mergeHome, optionsFromBoard, optionsFromQuick, usableMatch } from "./options";
import { ctxKey, fetchKey, makeCtx } from "./context-vector";
import { type BoardAll, type ScoredOption, explain, rank } from "./score";
import { type HomeLog, EMPTY_LOG, bumpShown, logItems, logKey, parseLog, recordDismiss, recordPick, serializeLog, shownKey } from "./home-log";
import { buildKnown, detectSources, openHref, poolItems, sameList, sprintWords, targetCtx, typedTerms } from "./home-ctx";
import type { SpellKit } from "./live-pure";
import { emptyTrace, traceAware, traceFront, traceGate, traceOptions, traceReduce, type RunTrace } from "./trace-pure";
import { currentFront, splitAllowed as frontSplitAllowed } from "../front/actions";
import { isFresh } from "../front/flow";
import { makeWarmer } from "../front/warm";
import { warmLocal } from "../ondevice/actions";
import type { FrontOutcome } from "../front/types";
import { type ChatResult, emitChatResult, onChatResult } from "./result";
import { TraceFold } from "./trace";
import { panelChoices, type GearFocus } from "../gear/pure";
import { parseRefined } from "./refine";
import { Suggestions } from "./suggestions";
import type { TurnItem } from "../turn/pure";
import { useTurn } from "../turn/use-turn";
import { checkNow, getTeam, registerMachine } from "../network/actions";
import type { TeamResponse } from "../network/types";
import { loadSettings } from "../settings/actions";
import type { Aware } from "../gabriel/types";
import { awareLine, awareOf, carriesAware } from "./aware-pure";
import { useFlags } from "./use-flags";
import { type StartInputs, useStart } from "./use-start";
import { addressAction, usableRepo } from "./start-pure";
import { updateInstall, updateRestart } from "../update/actions";
import { useDeptHealth } from "../pack/health";
import { AgentTurn, AnswerBlock, DeclinedLine, Prose, RequestLine, TurnActions, UserTurn } from "./turn";
import { useStickToBottom } from "./use-stick-to-bottom";

// Cards and panels that are not on the first paint: each loads when a turn first needs it (and warms in idle time below).
const PlanCard = dynamic(() => import("../production/plan-card").then((m) => m.PlanCard));
const RememberCard = dynamic(() => import("./remember-card").then((m) => m.RememberCard));
const SpecCard = dynamic(() => import("./stage-turn").then((m) => m.SpecCard));
const StageTurn = dynamic(() => import("./stage-turn").then((m) => m.StageTurn));
const ContinueIn = dynamic(() => import("./continue").then((m) => m.ContinueIn));
const SplitPlanCard = dynamic(() => import("../gabriel/plan-card").then((m) => m.PlanCard));
const FiledCheck = dynamic(() => import("./filed-check").then((m) => m.FiledCheck));
const Wizard = dynamic(() => import("./wizard").then((m) => m.Wizard));
const RequestCards = dynamic(() => import("../network/request-cards"));
const SubmitWork = dynamic(() => import("../tasks/submit-work").then((m) => m.SubmitWork));
const ActivityRows = dynamic(() => import("./activity").then((m) => m.ActivityRows));
const ClaudeStatus = dynamic(() => import("./activity").then((m) => m.ClaudeStatus));
/** After the first paint, in idle time: fetch what a first message will need, so it never waits on a chunk. */
const warmCards = () => {
  void import("./activity");
  void import("./stage-turn");
  void import("./wizard");
  void import("./remember-card");
  void import("./continue");
  void import("./filed-check");
  void import("../production/plan-card");
  void import("../gabriel/plan-card");
  void import("../network/request-cards");
  void import("../tasks/submit-work");
};

/**
 * The machine's home — the chat in mkan's /find shell, with no bar: the greeting mid-screen with
 * starter cards above a pill composer pinned to the bottom, user bubbles, plain agent text, folded tool
 * steps and an orange working line. The mega menu (layout) holds chats, lanes and settings.
 */
/** The one line a private chat says when a send would leave Kun and Claude. */
const stopLine = (stop: Exclude<PrivacyStop, null>, isAr: boolean): string => {
  const c = stop === "image" ? mentionCopy.stopImage : stop === "issue" ? mentionCopy.stopIssue : mentionCopy.stopAgent;
  return isAr ? c.ar : c.en;
};

export default function ChatContent({
  lang,
  session: resume,
  title: resumeTitle,
  prompt,
  task,
}: {
  lang: Locale;
  session?: string;
  /** What a session the app does not remember (one begun in a terminal) is called: its first prompt. */
  title?: string;
  prompt?: string;
  /** A started task (`databayt/<repo>#<n>`): its runs get TASK.md and the task's repos. */
  task?: string;
}) {
  const isAr = lang === "ar";
  const t = tr(isAr);
  const router = useRouter();
  const inApp = useInMachine();
  useEffect(() => (inApp === true ? whenIdle(warmCards) : undefined), [inApp]);
  const [pack, setPack] = useState<PackInfo | null>(null);
  const ctx = useWorkingContext(inApp === true);
  const health = useDeptHealth(inApp === true ? ctx.dept : "");
  const turn = useTurn(inApp === true, isAr);
  const [messages, setMessages] = useState<Message[]>([]);
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;
  /** The words in the box, as a state: the gear's ring waits while there are any. */
  const [boxHas, setBoxHas] = useState(false);
  /** The department's people online, cached and never awaited before a send. */
  const teamRef = useRef<TeamResponse | null>(null);
  /** What the company context is built from, read at send time. */
  const awareIn = useRef<{ ctx: import("./context-vector").ChatCtx | null; login: string; sprint: BoardSprint | null }>({ ctx: null, login: "", sprint: null });
  /** What a started request reads of the chat (the newest render's), and the settings it reads fresh. */
  const startIn = useRef<StartInputs>(null as unknown as StartInputs);
  const { flags, readAskFirst } = useFlags(inApp === true);
  const { starter, view: startView, cardAt, startRequest, startGear, autoStart } = useStart(inApp === true, startIn, readAskFirst, ctx.dept, messages.length === 0, ctx.local && ctx.profile ? (pack?.department ?? null) : null);
  useEffect(() => {
    if (inApp !== true || !ctx.dept) return;
    let live = true;
    const read = () =>
      void getTeam(ctx.dept)
        .then((t) => {
          if (live) teamRef.current = t;
        })
        .catch(() => {});
    read();
    const timer = setInterval(read, 5 * 60_000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [inApp, ctx.dept]);
  /** An accepted plan that asked the agent to file an issue: what to look for, and since when. */
  const [filing, setFiling] = useState<{ query: string; since: string; n: number } | null>(null);
  const [session, setSession] = useState<string | null>(resume ?? null);
  /** The gate's department scores for the chat's first message, and whether its "Split into steps" card is open. */
  const [firstScores, setFirstScores] = useState<Record<string, number> | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  /** The department the first message ran in (the gate's pick, else the selected one), and whether its data is `own`. */
  const [firstDept, setFirstDept] = useState<string | null>(null);
  const [splitOk, setSplitOk] = useState(false);
  /** Agents installed here and the chat seats, for "ask Codex to…" at the start of a first message. */
  const targetRows = useTargetRows(inApp === true);
  /** Which agents and seats are ready: a saved one that is not is replaced by Kun, with one muted line saying why. */
  const ready = useReady();
  // What the chat commands read (agents, seats, tools; models only when a command needs them).
  const cmdData = useCommandData(inApp === true, isAr ? "كُن" : "Kun");
  const [resumed, setResumed] = useState<string | null>(resumeTitle ?? null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [speakReplies] = useReadAloud();
  /** The brief an option or ✨ writes into the home composer. */
  const [fill, setFill] = useState<Fill | null>(null);
  /** The station's superset of candidates (`board --all`) for the department and repo; `value` null = an older kun: the old board below serves. */
  const [boardAll, setBoardAll] = useState<{ key: string; value: BoardAll | null } | null>(null);
  /** The older single board, read only when `board --all` is not there (the fallback path). */
  const [board, setBoard] = useState<{ base: string; value: Board } | null>(null);
  /** Where chat turns go (kun, a code agent, a seat): part of the context vector. */
  const [target, setTarget] = useState<string>(KUN);
  /** The model and effort fixed for that target (this chat's own pick first): the `/model` row says it. */
  const [pickNow, setPickNow] = useState<ReturnType<typeof readPick>>(null);
  /** The gate's dictionary and hotwords: the live spelling's first source. */
  const [vocab, setVocab] = useState<Vocab | null>(null);
  /** The gate's packs and task categories, read once for the hint under the first message (the gate's own cache serves `prepare`). */
  const [gateKit, setGateKit] = useState<{ packs: GatePack[]; categories: CategoryFile } | null>(null);
  /** What the box names (repos, blocks, skills, subs), 150 ms after the last key: the vector's `typed`. */
  const [typed, setTyped] = useState<string[]>([]);
  const typedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** `from→to` pairs the person undid this session. */
  const rejected = useRef(new Set<string>());
  /** What the home remembers about each option (shown, picked, dismissed); the ref is the truth, the state is what ranking reads. */
  const [homeLog, setHomeLog] = useState<HomeLog>(EMPTY_LOG);
  const logRef = useRef<HomeLog>(EMPTY_LOG);
  /** The board the shown counts were last bumped for. */
  const bumpedFor = useRef<unknown>(null);
  /** The "why these options" lines of the home as it stands: the trace of the next first message keeps them. */
  const explainRef = useRef<string[]>([]);
  /** A quick action's tool is running. */
  const [running, setRunning] = useState(false);
  /** Results that arrived while a run was streaming: they join the transcript after it. */
  const pendingResults = useRef<ChatResult[]>([]);
  /** The sprint the last board of a department and repo printed: the open issue of the person's own task is read from it. */
  const [sprintOf, setSprintOf] = useState<{ base: string; sprint: BoardSprint | null }>({ base: "", sprint: null });
  /** The formula the box was last filled from: its `record` says what accepting the plan creates. */
  const stationRef = useRef<{ id: string; record: string } | null>(null);
  /** A route to keep across the silent department switch ✨ may make. */
  const carry = useRef<{ dept: string; route: string | null } | null>(null);
  /** The composer's text, for a held task's Submit. */
  const draft = useRef("");
  /** What the box remembers while a first message is written: the options picked, the details passed over, the free text asked. */
  const hintState = useRef<HintState>(EMPTY_HINT_STATE);
  /** The options under the box while it asks for a detail (the composer reports them), and how the rows reach back into it. */
  const [intentView, setIntentView] = useState<IntentView | null>(null);
  const intentControl = useRef<IntentControl | null>(null);
  const detectRef = useRef<ReturnType<typeof detectSources> | null>(null);
  const onDraft = useCallback((text: string) => {
    draft.current = text;
    setBoxHas(text.trim().length > 0);
    // An empty box starts the message again: nothing picked, nothing passed over.
    if (!text.trim()) hintState.current = EMPTY_HINT_STATE;
    if (typedTimer.current) clearTimeout(typedTimer.current);
    typedTimer.current = setTimeout(() => {
      const next = detectRef.current ? typedTerms(text, detectRef.current) : [];
      setTyped((was) => (sameList(was, next) ? was : next));
    }, 150);
  }, []);
  useEffect(
    () => () => {
      if (typedTimer.current) clearTimeout(typedTimer.current);
    },
    [],
  );
  /** Where the next prompt runs, silently: the option's or refine's route, else the pack default. */
  const [routeId, setRouteId] = useState<string | null>(null);
  const fillN = useRef(0);
  /** What the formula asked for (model, effort), spent by the next send. Settings → Model may pin the model over it. */
  const [formulaModel, setFormulaModel] = useState<string | null>(null);
  const [formulaEffort, setFormulaEffort] = useState<string | null>(null);
  const runModel = useRef<{ model: Family | null; effort: string | null }>({ model: null, effort: null });
  runModel.current = { model: familyOf(formulaModel), effort: formulaEffort };
  /** The film selected in the production strip: formulas on an existing film fill `project` with it. */
  const filmRef = useRef<string | null>(null);
  // The settings panel (the /social/publish gear): the film's stages, scenes and brand.
  const [settingsOpen, setSettingsOpen] = useState(false)
  /** The strip re-reads the film when the chat locks a stage by script. */
  const [refresh, setRefresh] = useState(0)
  /** The stage whose discussion this chat is (a chat per film + stage), and whether it was opened without `station stage`. */
  const stageChat = useRef<{ film: string; stage: string; fallback: boolean } | null>(null)
  const rev = useRef(0)
  const [lockError, setLockError] = useState<string | null>(null)
  const toggleSettings = useCallback(() => setSettingsOpen((o) => !o), [])
  const onFilm = useCallback((id: string | null) => {
    filmRef.current = id;
  }, []);
  /** A video attached through + → Videos, until the next send: formulas with a `source` slot take its path. */
  const sourceRef = useRef<string | null>(null);
  /** The gear's choices as slots (a film's Format/Style, a deal's market and stage): the department's formulas are filled with them. */
  const slotsRef = useRef<Record<string, string> | null>(null);
  const onSettings = useCallback((slots: Record<string, string> | null) => {
    slotsRef.current = slots;
  }, []);
  /** The last fill: what it wrote, so an attached video can refill it while the box is untouched. */
  const lastFill = useRef<{ id: string; set: Record<string, string>; prompt: string } | null>(null);
  /** When the person tapped the formula the next send runs (ms), for the run's timing line. */
  const tapRef = useRef<number | null>(null);
  const speakRef = useRef(false);
  speakRef.current = speakReplies;
  /**
   * The department the main gate sent this chat to, when it is not the one selected by hand: its routes (accept and
   * the follow-ups use them) and the id every later turn of the session passes to Rust. Null: the selected one.
   */
  const [pinned, setPinned] = useState<{ dept: string; routes: Route[]; defaultRoute: string | null } | null>(null);
  const sessionDept = useRef<string | null>(null);
  /** The sub-department and block a resumed chat was filed under; its follow-up turns keep them. */
  const sessionCtx = useRef<{ sub: string; block: string } | null>(null);
  /** Sends the person stopped while the gate was still preparing them (refine runs first when the text is loose). */
  const stoppedRef = useRef(new Set<string>());
  const isArRef = useRef(isAr);
  isArRef.current = isAr;
  /** Another model's answers (`/ask`) waiting for this chat's next normal turn, sent once as data. */
  const busAnswers = useRef<BusAnswer[]>([]);
  /** The folders this chat may open (tagged with @ or attached): kept for every later turn, so a resumed session has the same access. New chat clears them. */
  const chatDirs = useRef<string[]>([]);
  /** A discussion's repo, for the whole chat (a resumed chat runs in the folder it began in). Null: the repo picked. */
  const chatRepo = useRef<string | null>(null);
  /** A CRM record is in this chat: it is private until New chat (Kun or Claude only, nothing public). The ref is read at send time; the state redraws what depends on it. */
  const chatPrivate = useRef(false);
  const [privChat, setPrivChat] = useState(false);
  const markPrivate = useCallback(() => {
    chatPrivate.current = true;
    setPrivChat(true);
  }, []);
  /** The ids of the agent runs this chat started: a `bus://result` for any other job is not this chat's. */
  const busJobs = useRef(new Set<string>());
  /** The running `/image` job (stopped through the door, not the chat). */
  const imageJob = useRef<string | null>(null);
  /** The agent lane the chat's last run went to: a different one on the next run gets the chat's last turns as a handoff. */
  const lastRunLane = useRef<string | null>(null);
  /** A message whose split card the person closed: sent again as it is, it goes on without the front layer (no second card). */
  const frontSkip = useRef<string | null>(null);

  // The language chosen in Settings opens the app next time: a stored one that differs from the URL wins.
  useEffect(() => {
    const stored = storedLang();
    if (stored && stored !== lang)
      router.replace(
        swapLocale(window.location.pathname, window.location.search, stored),
      );
  }, [lang, router]);

  // The department's pack follows Settings live (the menu, chat and sidebar share one department).
  useEffect(() => {
    if (!inApp || !ctx.dept) return;
    void packInfo(ctx.dept).then(setPack).catch(() => setPack(null));
  }, [inApp, ctx.dept]);
  // Split into steps opens issues, mostly public: offered only when the department the chat really ran in keeps `own` data.
  useEffect(() => {
    if (!firstDept) return setSplitOk(false);
    let live = true;
    void packInfo(firstDept)
      .then((p) => live && setSplitOk(p?.data === "own"))
      .catch(() => live && setSplitOk(false));
    return () => {
      live = false;
    };
  }, [firstDept]);

  // The catalog (skills and their keywords) and the department's formulas feed the "/" menu and the keyword chip.
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [formulaList, setFormulaList] = useState<{ dept: string; list: FormulaMeta[] }>({ dept: "", list: [] });
  const probeN = useRef(0);
  useEffect(() => {
    if (inApp === true) void loadCatalog().then(setCatalog);
  }, [inApp]);
  useEffect(() => {
    if (!inApp || !ctx.dept) return;
    let live = true;
    void loadFormulas(ctx.dept).then((list) => live && setFormulaList({ dept: ctx.dept, list }));
    return () => {
      live = false;
    };
  }, [inApp, ctx.dept]);
  const hidden = ctx.profile?.hidden;
  const skillMatches = useCallback(
    (text: string) => matchSkills(text, catalog, ctx.dept, hidden ?? []),
    [catalog, ctx.dept, hidden],
  );
  const slashEntries = useMemo<SlashEntry[]>(() => {
    const formulas: SlashEntry[] = (formulaList.dept === ctx.dept ? formulaList.list : []).map((f) => ({
      kind: "formula",
      id: f.id,
      name: f.id,
      title: (isAr ? f.label_ar || f.label_en : f.label_en || f.label_ar) || f.id,
      hint: f.intent,
      keywords: [f.label_en, f.label_ar],
      group: 0,
      icon: f.icon,
    }));
    const kit = packIds(catalog, ctx.dept);
    const skills: SlashEntry[] = catalog
      .filter((i) => i.id.startsWith("skill:") && !(hidden ?? []).some((h) => h === i.id || h === i.name))
      .map((i) => ({
        kind: "skill",
        id: i.id,
        name: i.name,
        title: (isAr ? i.title_ar || i.title : i.title) || i.name,
        hint: (isAr ? i.description_ar || i.description : i.description) ?? "",
        keywords: i.keywords,
        group: kit.has(i.id) ? 1 : 2,
      }));
    // A command wins over a skill of the same name: the skill's row is not offered.
    return [
      ...commandEntries(isAr, cmdData.snap.toolIds, pickNow?.label || pickNow?.model || null),
      ...formulas,
      ...skills.filter((x) => !hiddenByCommand(x.name, cmdData.snap.toolIds)).sort((a, b) => a.group - b.group || a.name.localeCompare(b.name)),
    ];
  }, [formulaList, catalog, ctx.dept, hidden, isAr, cmdData.snap.toolIds, pickNow]);
  /** The rows for a command's argument (`/model op`): the models, efforts, agents or targets that fit. */
  const commandArgs = useCallback(
    (command: CommandName, fragment: string) => completeArgs(command, fragment, { isAr, lanes: cmdData.snap.lanes, rows: cmdData.snap.rows, current: target }),
    [isAr, cmdData.snap.lanes, cmdData.snap.rows, target],
  );
  const loadCommandModels = cmdData.load;
  const onCommandOpen = useCallback(
    (command: CommandName) => {
      if (command === "model" || command === "effort") void loadCommandModels(true);
    },
    [loadCommandModels],
  );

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

  // The gate's pool: what this department's people send again and again. It feeds the empty box's suggestions
  // and the ghost text; Rust rebuilds it after every record, so it is read again whenever a new chat opens.
  const [pool, setPool] = useState<{ dept: string; list: PoolEntry[] }>({ dept: "", list: [] });
  useEffect(() => {
    if (!inApp || !ctx.dept || !isEmpty) return;
    let live = true;
    void gatePool("", ctx.dept, 200).then((list) => live && setPool({ dept: ctx.dept, list }));
    return () => {
      live = false;
    };
  }, [inApp, ctx.dept, isEmpty]);
  /** The completion of the line under the caret (ghost text), from the pool ranked for this department. */
  const ghost = useCallback(
    async (prefix: string): Promise<string | null> => {
      if (!ctx.dept) return null;
      const list = await gatePool(prefix, ctx.dept, 200);
      return complete(prefix, list, ctx.dept, Date.now())[0]?.completion ?? null;
    },
    [ctx.dept],
  );

  /**
   * What the first message still lacks (Rust reads it; the grey words are never inserted) and the options for it. The same inputs
   * `prepare` reads at send time, and only where `sendRouted` would run the full gate: a reply, a task's chat, a stage chat or a
   * filled formula has none.
   */
  const hint = useCallback(
    async (text: string): Promise<IntentHint | null> => {
      if (!gateKit || task || session || stageChat.current || stationRef.current || messages.some((m) => !m.result && !m.command)) return null;
      const before = hintState.current;
      const out = await readHint(
        text,
        { selectedDept: sessionDept.current ?? ctx.dept, repo: ctx.repo || null, hidden: hidden ?? [], rejected: [...rejected.current], fallback: gateKit.categories.fallback },
        before,
        { read: intentRead, options: intentOptions },
      );
      // A pick, a skip, an empty box or a send while Rust was reading changed what is remembered: this answer does not overwrite it.
      if (hintState.current === before) hintState.current = out.state;
      return out.hint;
    },
    [gateKit, task, session, messages, hidden, ctx.dept, ctx.repo],
  );
  /** An option was picked: its words are in the box; the pick counts while they stay there. */
  const onPickOption = useCallback((slot: string, o: { value: string }) => {
    const rest = hintState.current.picks.filter((p) => p.slot !== slot);
    hintState.current = { ...hintState.current, picks: [...rest, { slot, value: o.value }] };
  }, []);
  /** Esc, or ✕ on a row: the detail is not asked again for this message. */
  const onSkipSlot = useCallback((slot: string) => {
    const was = hintState.current;
    hintState.current = { ...was, skipped: was.skipped.includes(slot) ? was.skipped : [...was.skipped, slot], free: was.free?.slot === slot ? null : was.free };
  }, []);

  /** The department's repeated prompts, as the ranker's pool. */
  const poolList = useMemo(() => (pool.dept === ctx.dept ? poolItems(pool.list, ctx.dept) : []), [pool, ctx.dept]);

  useEffect(() => {
    if (!inApp || !resume) return;
    void getSession(resume)
      .then((s) => {
        setResumed(s?.title ?? resumeTitle ?? null);
        // The session keeps the department it started in (the gate may have sent it elsewhere than the one selected now):
        // later turns ask Rust for it again, and its routes are the ones accept and the follow-ups use.
        sessionCtx.current = s && (s.sub || s.block) ? { sub: s.sub ?? "", block: s.block ?? "" } : null;
        if (s?.department) {
          sessionDept.current = s.department;
          void packInfo(s.department)
            .then((p) => p && setPinned({ dept: s.department, routes: p.routes, defaultRoute: p.default_route }))
            .catch(() => {});
        }
      })
      .catch(() => setResumed(resumeTitle ?? null));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the title only names a session the app has no record of
  }, [inApp, resume]);

  const busy = jobId !== null;
  /** Runs that ended well: each one asks for the grey next message. */
  const [ended, setEnded] = useState(0);
  const suggested = useSuggest({ ended, messages, busy, off: privChat || !!stageChat.current, dept: ctx.dept });
  /** Stop: a run is stopped in Rust; a send still being prepared (refine runs first) never starts. */
  const stopJob = () => {
    if (!jobId) return;
    stoppedRef.current.add(jobId);
    void (imageJob.current === jobId ? busStop(jobId) : stop(jobId));
  };
  const last = messages.at(-1);
  /** The last real turn: a result an app sent back, or a command and its reply, is not one (Accept, the wizard and the follow-ups belong to the turn before it). */
  const lastIdx = messages.findLastIndex((m) => !m.result && !m.command);
  const lastTurn = lastIdx >= 0 ? messages[lastIdx] : undefined;
  const {
    ref: scrollRef,
    onScroll,
    away,
    scrollToBottom,
  } = useStickToBottom(
    `${messages.length}.${last?.text.length ?? 0}.${last?.tools.length ?? 0}.${last?.live}`,
  );

  /** A menu under the box in a chat grows the bottom bar and shrinks the conversation: a reader at the end stays at the end. */
  const keepEnd = useCallback(() => {
    if (!away) requestAnimationFrame(() => scrollToBottom(false));
  }, [away, scrollToBottom]);

  const patchLast = useCallback((f: (m: Message) => Message) => {
    setMessages((all) => all.map((m, i) => (i === all.length - 1 ? f(m) : m)));
  }, []);

  /** A stage chat remembers its session, so the stage's discussion is its own chat next time. */
  const rememberStageSession = useCallback((id: string) => {
    const s = stageChat.current;
    if (!s) return;
    try {
      localStorage.setItem(stageSessionKey(s.film, s.stage), id);
    } catch {}
  }, []);

  const onEvent = useCallback(
    (e: Event) => {
      // A tool still running when the next thing arrives has finished.
      const settle = (m: Message): Message =>
        m.live ? { ...m, tools: [...m.tools, m.live], live: null } : m;
      switch (e.kind) {
        case "started":
          setSession(e.session);
          rememberStageSession(e.session);
          break;
        case "text":
          patchLast((m) => ({
            ...settle(m),
            text: m.text ? `${m.text}\n\n${e.text}` : e.text,
          }));
          break;
        case "tool":
          patchLast((m) => ({ ...settle(m), live: e.name }));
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
            const { prose, questions, plan, spec, remember } = failed
              ? { prose: m.text || e.result || "", questions: null, plan: null, spec: null, remember: null }
              : parseTurn(m.text || e.result || "");
            return {
              ...settle(m),
              streaming: false,
              text: prose,
              asked: questions,
              planBlock: plan,
              spec,
              remember,
              error: failed ? (why?.kind ? why.text : t(copy.runError)) : undefined,
              failKind: why?.kind ?? undefined,
            };
          });
          break;
        case "error":
          patchLast((m) => {
            const why = plainFailure(e.message, isAr, chatPrivate.current);
            return { ...settle(m), streaming: false, error: why.text, failKind: why.kind ?? undefined };
          });
          break;
      }
    },
    [patchLast, isAr, t, rememberStageSession],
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
        void speakReplyIfAvailable(speakSummary(parseTurn(finalText).prose), isAr ? "ar" : "en");
      }
    },
    [isAr],
  );

  const send = useCallback(
    async (
      prompt: string,
      base: Message[] = messages,
      route?: string | null,
      extra?: Pick<Message, "answers" | "declined" | "card">,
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
         * The main gate: `full` (a new chat's first message) scores the department, picks the route, refines a loose text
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
      // Any send ends a pending request of the one way to start: it can never run later, in another chat.
      starter.cancelPending();
      // A private chat goes to Kun or Claude only: a send that would go elsewhere stops here, before anything starts.
      const priv = answerPrivate(hasCrm(text), chatPrivate.current);
      const stop = privacyStop({ priv, target: opts?.target ?? readTarget() });
      if (stop) {
        const line = stopLine(stop, isArRef.current);
        setMessages([
          ...base,
          { role: "user", text, tools: [], live: null, local: true, front: "answer", command: true },
          { role: "assistant", text: line, tools: [], live: null, local: true, front: "answer", command: true },
        ]);
        return;
      }
      if (priv) markPrivate();
      // What the gate, the front layer and the title read never holds the CRM record: it is taken out here and put back in the prompt.
      const seen = readable(text);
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
      const ranInPlan = routes.find((r) => r.id === route)?.mode === "plan";
      if (opts?.dirs?.length) chatDirs.current = mergeDirs(chatDirs.current, opts.dirs);
      // A web seat cannot open a file on this computer: it sees the path's name only. One line under the turn says so.
      const seatPath = (opts?.target ?? readTarget()).startsWith("seat:") && localRefs(text).length > 0;
      setMessages([
        ...base,
        { role: "user", text, tools: [], live: null, ...extra, ...(opts?.dirs?.length ? { dirs: opts.dirs } : {}), ...(seatPath ? { seatPath: true } : {}), ...(priv ? { private: true } : {}) },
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
          formula: opts?.formula ?? (stageChat.current && !stageChat.current.fallback ? "video.spec.stage" : undefined),
        },
      ]);
      requestAnimationFrame(() => scrollToBottom());
      const startedAt = Date.now();
      let askText = opts?.askAs ?? text;
      let askRoute = route ?? null;
      let askDept = sessionDept.current;
      let gateId = "";
      let end: Outcome | null = null;
      let seenSession: string | null = opts?.session !== undefined ? opts.session : session;
      let finalText = "";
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
        } else if (e.kind === "error") end = "fail";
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
              catalog,
              hidden: hidden ?? [],
              mode: opts.gate.mode,
              picks: opts.gate.picks,
              route: route ?? null,
              refine: (t, d) => refine(t, ctx.repo || null, d, refineFocus(focusRef.current)),
              // The front layer reads a first message only when it goes to Kun's own run (not a code agent or a chat seat the person picked).
              front: opts.gate.mode === "full" && readTarget() === KUN && !skipFront ? await currentFront() : null,
              splitAllowed: priv ? async () => false : frontSplitAllowed,
            });
            askText = restoreCrm(g.prompt, seen.rows);
            gateId = g.id;
            front = g.front;
            trace = traceGate(trace, g.gate, g.stages.refine ?? null);
            if (opts.gate.mode === "full" && explainRef.current.length) trace = traceOptions(trace, explainRef.current);
            keepTrace();
            if (opts.gate.mode === "full") {
              setFirstScores(g.gate.scores ?? null);
              setFirstDept(g.department ?? askDept ?? ctx.dept);
              askRoute = g.route ?? askRoute;
              if (g.department) {
                askDept = g.department;
                sessionDept.current = g.department;
                setPinned({ dept: g.department, routes: g.pack?.routes ?? [], defaultRoute: g.pack?.default_route ?? null });
              }
              patchLast((m) => ({ ...m, route: askRoute, plan: g.plan, record: g.plan ? (stationRef.current?.record ?? null) : null }));
            }
          } catch {
            // the gate never costs a send: the person's own text goes as typed
          }
        }
        if (!opts?.askAs && !stageChat.current) askText += panelChoices(gear.composedRef.current, isAr);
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
          lastRunLane.current && lastRunLane.current !== lane && !toSeat && !(lane !== "claude" && (chatPrivate.current || base.some((m) => m.trace?.route?.dataClass === "private")))
            ? formatHandoff(base.filter((m) => !m.local && !m.error && m.text.trim()).map((m) => ({ role: m.role, text: m.text }))) || null
            : null;
        lastRunLane.current = lane;
        const bus = attachBusAnswers(askText, busAnswers.current, { toSeat, toClaude: lane === "claude" });
        if (bus.used) busAnswers.current = [];
        // The company context: a NEW chat on Kun's own Claude run only, never a resumed chat, another agent or a web seat, and never
        // with the setting off. The team is whatever was cached (nothing waits). `related` comes from the person's own words only.
        const askSession = opts?.session !== undefined ? opts.session : session;
        let aware: Aware | null = null;
        const air = awareIn.current;
        if (air.ctx && lane === "claude" && carriesAware({ target: runTarget, session: askSession, resumed: !!resumedCtx, setting: flags.current.aware })) {
          aware = awareOf(air.ctx, air.login, new Date(), { sprint: air.sprint, team: teamRef.current, text: opts?.words !== undefined ? opts.words : opts?.gate ? seen.text : "" });
          if (aware) {
            trace = traceAware(trace, awareLine(aware, isAr));
            keepTrace();
          }
        }
        await ask(bus.prompt, { jobId: id, aware, session: opts?.session !== undefined ? opts.session : session, title, taskId: task ?? null, repo: (chatRepo.current ?? ctx.repo) || null, route: askRoute, model, effort, timing, department: askDept, sub: askSub || null, block: askBlock || null, target: opts?.target, handoff, tool: opts?.tool ?? null, dirs: chatDirs.current, private: chatPrivate.current }, track);
      } catch (err) {
        end = "fail";
        {
          const why = plainFailure(String(err instanceof Error ? err.message : err), isArRef.current, chatPrivate.current);
          patchLast((m) => ({ ...m, streaming: false, error: why.text, failKind: why.kind ?? undefined }));
        }
      } finally {
        const finalTrace = trace;
        patchLast((m) => ({
          ...m,
          streaming: false,
          tools: m.live ? [...m.tools, m.live] : m.tools,
          live: null,
          trace: finalTrace,
        }));
        setJobId(null);
        if (end === "ok") setEnded((n) => n + 1);
        if (gateId) void closeGate(gateId, end, startedAt, seenSession, opts?.gate?.source, finalText, finalTrace);
      }
    },
    [messages, busy, session, task, ctx.repo, ctx.dept, ctx.sub, ctx.block, ctx.blocks, routes, onEvent, patchLast, scrollToBottom, catalog, hidden, isAr, closeGate, markPrivate, starter],
  );

  /** Runs the last prompt again, in place of the failed answer. */
  const retry = () => {
    const i = messages.findLastIndex((m) => m.role === "user" && !m.local);
    if (i >= 0) {
      const u = messages[i]!;
      if (u.private) markPrivate();
      // A tool's turn (`/blender …`) runs again as the command, so the tool is loaded again.
      const cmd = parseCommand(u.text, cmdData.snap.toolIds);
      if (cmd && !busy) {
        setMessages(messages.slice(0, i));
        void runCommand(cmd, u.text, messages.slice(0, i), u.dirs);
        return;
      }
      const again = !session && messages.slice(0, i).every((m) => !!m.front) && !u.answers?.length && !u.declined && !u.card && !task && !stageChat.current;
      void send(u.text, messages.slice(0, i), messages[i + 1]?.route ?? null, { answers: u.answers, declined: u.declined, card: u.card }, { ...(again ? { gate: { source: "typed" as const, mode: "full" as const } } : {}), dirs: u.dirs });
    }
  };

  /** "Use Kun" beside Retry: the same message again on Kun, with its folders and private flag; the saved target stays as it was. */
  const sendToKun = () => {
    const i = messages.findLastIndex((m) => m.role === "user" && !m.local);
    if (i < 0 || busy) return;
    const u = messages[i]!;
    if (u.private) markPrivate();
    const again = !session && messages.slice(0, i).every((m) => !!m.front) && !u.answers?.length && !u.declined && !u.card && !task && !stageChat.current;
    void send(u.text, messages.slice(0, i), messages[i + 1]?.route ?? null, { answers: u.answers, declined: u.declined, card: u.card }, { ...(again ? { gate: { source: "typed" as const, mode: "full" as const } } : {}), dirs: u.dirs, target: KUN });
  };

  const newChat = () => {
    if (busy) return;
    starter.clear();
    cardAt.current = null;
    setMessages([]);
    setSession(null);
    setResumed(null);
    stageChat.current = null;
    stationRef.current = null;
    sourceRef.current = null;
    lastFill.current = null;
    sessionDept.current = null;
    sessionCtx.current = null;
    frontSkip.current = null;
    busAnswers.current = [];
    chatDirs.current = [];
    chatRepo.current = null;
    chatPrivate.current = false;
    setPrivChat(false);
    // What `s` in the model picker set for this chat goes with it.
    clearChatPick();
    // A late result of the chat just left must not land in this one.
    busJobs.current.clear();
    lastRunLane.current = null;
    setPinned(null);
    if (resume) router.replace(`/${lang}/`);
  };

  // The menu's "New chat" and its delete both reach the open chat through window events.
  const newChatRef = useRef(newChat);
  newChatRef.current = newChat;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  useEffect(() => {
    const onNew = () => newChatRef.current();
    const onDeleted = (e: globalThis.Event) => {
      if ((e as CustomEvent<string>).detail === sessionRef.current)
        newChatRef.current();
    };
    window.addEventListener(NEW_CHAT_EVENT, onNew);
    window.addEventListener(CHAT_DELETED_EVENT, onDeleted);
    return () => {
      window.removeEventListener(NEW_CHAT_EVENT, onNew);
      window.removeEventListener(CHAT_DELETED_EVENT, onDeleted);
    };
  }, []);

  // One gear for every department, from `station settings`: Video keeps its film strip as the whole panel.
  // It is a hook, so it sits above the early returns; the stage handler is defined further down.
  const onStageRef = useRef<(name: string) => void>(() => {});
  // The sub-department and block selects lead the gear's first row (moved out of the line under the composer).
  const deptNow = ctx.profile?.departments.find((d) => d.name === ctx.dept);
  // The pack's default sub: the select has no "All of ..." row for it, and it stands in for a sub not yet read.
  const defaultSub = deptNow?.subs.find((x) => x.default)?.name ?? "";
  const gearFocus: GearFocus = {
    deptTitle: { en: deptNow?.title ?? ctx.dept, ar: deptNow?.title_ar || deptNow?.title || ctx.dept },
    subs: (deptNow?.subs ?? []).map((x) => ({ name: x.name, title: { en: x.title, ar: x.title_ar || x.title } })),
    sub: ctx.sub || defaultSub,
    defaultSub: defaultSub || null,
    onSub: ctx.setSub,
    blocks: ctx.blocks.map((b) => b.name),
    block: ctx.block,
    onBlock: ctx.setBlock,
  };
  // The draft attached for "Change with Kun": its chip, and it lets go when the department changes.
  const refineTarget = useRefineTarget();
  const refineChip = refineTarget && refineTarget.dept === ctx.dept ? { label: t(socialCopy.refineChip).replace("{brand}", refineTarget.label), onRemove: () => setRefineTarget(null) } : null;
  useEffect(() => {
    const cur = getRefineTarget();
    if (cur && cur.dept !== ctx.dept) setRefineTarget(null);
  }, [ctx.dept]);
  const gear = useGear({
    dept: ctx.dept,
    repo: ctx.repo,
    lang,
    busy,
    refresh,
    open: settingsOpen,
    onOpenChange: setSettingsOpen,
    onStage: (name) => onStageRef.current(name),
    onFilm,
    onSettings,
    focus: gearFocus,
    onAutoStart: () => autoStart.current(),
    fillInput: (id, set) => ({ set: slotsFor(id, set), focus: stationFocus(focusRef.current) }),
    holdAutoStart: boxHas,
  })

  // ---- the context vector: one key for everything the home reads ----
  const rawCtx = makeCtx({
    dept: ctx.dept,
    repo: ctx.repo,
    sub: ctx.sub,
    block: ctx.block,
    issue: focus.issue,
    target: targetCtx(target),
    model: formulaModel ?? "",
    effort: formulaEffort ?? "",
    gearPicks: gear.composed?.picks ?? {},
    health: level === "none" ? "" : level,
    lang: isAr ? "ar" : "en",
    typed,
  });
  const cKey = ctxKey(rawCtx);
  awareIn.current = { ctx: rawCtx, login: ctx.profile?.login ?? "", sprint: sprintNow };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says when the vector changed
  const chatCtx = useMemo(() => rawCtx, [cKey]);

  // What the text may name and what live spelling never "corrects": skills, agents, repos, blocks, departments, subs, the
  // person's own names and the gate's vocabulary.
  const termInputs = useMemo(
    () => ({
      catalog,
      hidden: hidden ?? [],
      repos: ctx.repos,
      blocks: ctx.blocks,
      depts: ctx.profile?.departments ?? [],
      people: [ctx.profile?.login ?? "", ...(ctx.profile?.name ?? "").split(/\s+/)].filter((x) => x.length > 2),
      vocab,
      // Dictation knows the titles of the sprint's tasks, except a private one's.
      sprintTitles: sprintWords(sprintNow?.tasks),
    }),
    [catalog, hidden, ctx.repos, ctx.blocks, ctx.profile, vocab, sprintNow],
  );
  const detect = useMemo(() => detectSources(termInputs), [termInputs]);
  detectRef.current = detect;
  const known = useMemo(() => buildKnown(termInputs), [termInputs]);
  const spellKit = useMemo<SpellKit>(() => ({ vocab, known, detect, rejected: rejected.current }), [vocab, known, detect]);

  // "For you" rows: what only this person can unblock now. They are scored (waiting), not pinned.
  const turnOptions = useMemo<HomeOption[]>(
    () =>
      (turn?.items ?? []).map((it) => ({
        key: `turn:${it.id}`,
        formula: null,
        logId: null,
        label: it.why ? `${it.title} · ${it.why}` : it.title,
        icon: null,
        set: {},
        prompt: it.prompt,
        route: null,
        refine: false,
        labelEn: it.title,
      })),
    [turn],
  );
  const turnByKey = useMemo(() => new Map<string, TurnItem>((turn?.items ?? []).map((it) => [`turn:${it.id}`, it])), [turn]);

  // The home's three rows: the station's candidates re-ranked by the vector on every change, synchronously.
  const scored = useMemo<ScoredOption[] | null>(() => {
    const all = boardAll?.key === fKey ? boardAll.value : null;
    if (!all) return null;
    return rank(all.candidates, chatCtx, all.weights, {
      pool: poolList,
      turn: turnOptions,
      log: logItems(homeLog),
      nowMs: Date.now(),
      sprint: sprintNow ? { end: sprintNow.end, login: ctx.profile?.login ?? "", tasks: sprintNow.tasks } : null,
    });
  }, [boardAll, fKey, chatCtx, poolList, turnOptions, homeLog, sprintNow, ctx.profile?.login]);
  // Why these three: the trace of the next first message keeps it. The shown counts grow once per board, never per re-rank.
  useEffect(() => {
    explainRef.current = scored ? explain(scored) : [];
    if (!scored || !isEmpty || bumpedFor.current === boardAll) return;
    bumpedFor.current = boardAll;
    if (scored.length) saveLog(bumpShown(logRef.current, scored.map((o) => o.id)));
  }, [scored, isEmpty, boardAll, saveLog]);

  // Results an app, plugin or tool sent back into the chat (`kun:chat-result`) join the open conversation. While a run
  // is streaming they wait: the stream patches the last message.
  const busyNow = jobId !== null;
  const busyRef = useRef(busyNow);
  busyRef.current = busyNow;
  const emptyRef = useRef(true);
  emptyRef.current = messages.length === 0;
  const addResult = useCallback(
    (r: ChatResult) => {
      // The home becomes the transcript and its box is a new one: the text being typed goes along.
      if (emptyRef.current && draft.current.trim()) setFill({ text: draft.current, focus: false, n: ++fillN.current });
      setMessages((all) => [
        ...all,
        { role: "assistant", text: r.body, tools: [], live: null, local: true, result: { source: r.source, title: r.title }, trace: r.trace, files: r.files },
      ]);
      requestAnimationFrame(() => scrollToBottom());
    },
    [scrollToBottom],
  );
  useEffect(
    () =>
      onChatResult((r) => {
        if (r.session && sessionRef.current && r.session !== sessionRef.current) return;
        if (busyRef.current) pendingResults.current.push(r);
        else addResult(r);
      }),
    [addResult],
  );
  // What the bus puts into the chat: a post, an answer or a picture from a run this chat started. Shown as text (never HTML, and
  // no card opens); it joins like any other result, so it waits while a run streams. Nothing here is queued as a bus answer:
  // an answer already went back to the agent that asked, and a post only displays.
  useEffect(() => {
    let off: (() => void) | null = null;
    let gone = false;
    void onBusResult((payload) => {
      const r = validBusResult(payload);
      if (!r || !isMine(busJobs.current, r)) return;
      const v = busView(r, (isArRef.current ? commandCopy.imageFailed.ar : commandCopy.imageFailed.en));
      // A result needs a title or a body to be shown: a picture with no words is titled by who made it.
      emitChatResult({ session: null, source: v.source, title: v.title || (v.body ? "" : v.source), body: v.body, files: v.files });
    }).then((un) => (gone ? un() : (off = un)));
    return () => {
      gone = true;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (busyNow || !pendingResults.current.length) return;
    const list = pendingResults.current.splice(0);
    for (const r of list) addResult(r);
  }, [busyNow, addResult]);

  /** A "Your turn" row: switch to its department, put the prepared prompt in the box, open the gear. */
  /** A "For you" row: a tap starts its request in its own department; the pencil (`edit`) puts it in the box. */
  const pickTurn = async (item: TurnItem, edit = false) => {
    if (item.kind === "update") {
      // Staged (macOS/Linux): only the restart is left. Otherwise download, install and restart now.
      await (item.restart ? updateRestart() : updateInstall()).catch(() =>
        router.push(`/${lang}/settings/`),
      );
      return;
    }
    if (item.kind === "link") {
      // Registration through the signed-in gh account; when gh is missing or signed out, Settings walks them through it.
      const ok = await registerMachine().then(Boolean, () => false);
      if (ok) await checkNow().catch(() => null);
      else router.push(`/${lang}/settings/`);
      return;
    }
    if (item.kind === "name" || !item.dept) {
      router.push(`/${lang}/settings/`);
      return;
    }
    if (!edit) return startRequest({ dept: item.dept, prompt: item.prompt, sentence: item.title, from: "option" });
    if (item.dept !== ctx.dept) await ctx.chooseDept(item.dept);
    setFill({ text: item.prompt, focus: true, n: ++fillN.current });
    setSettingsOpen(true);
  };

  if (inApp === null) return <ChatLoading />;
  if (!inApp) return <OpenInMachine lang={lang} />;

  const empty = messages.length === 0;
  // The older path, for a kun with no `board --all`: the board of this department and repo, the pool and "for you", merged.
  const boardOptions: HomeOption[] = board?.base === fKey ? optionsFromBoard(board.value, isAr) : [];
  const quickOptions: HomeOption[] = board?.base === fKey || boardAll?.key === fKey ? optionsFromQuick(pack?.quick_actions ?? [], ctx.repo, isAr) : [];
  const poolOptions: HomeOption[] =
    pool.dept === ctx.dept
      ? topPrompts(pool.list, ctx.dept, Date.now(), 3).map((text) => ({
          key: `pool:${text}`,
          formula: null,
          logId: null,
          label: text,
          icon: null,
          set: {},
          prompt: text,
          route: null,
          refine: false,
          labelEn: text,
        }))
      : [];
  const options: HomeOption[] = scored && scored.length > 0 ? scored : mergeHome(turnOptions, poolOptions, boardOptions, quickOptions);
  /** While the box asks for a detail of the message, its options take the place of the rows. */
  const intentList = intentView?.options.length ? intentRows(intentView.slot, intentView.options) : null;
  const chosen =
    routes.find((r) => r.id === routeId) ??
    routes.find((r) => r.id === pack?.default_route) ??
    routes[0] ??
    null;
  /** The route that carries work on: the first that is not plan mode. */
  const working = workingRoute(routes);
  /** Sends on the chosen route. A reply to a plan stays on the plan route: it answers or changes the plan. */
  const sendRouted = (text: string, source: GateSource = "typed", picks: IntentPick[] = [], dirs: string[] = [], route?: string | null): Promise<void> | void => {
    // A filled work order is for someone else: sending it asks the lead to create the issue, not to do the work.
    const order = stationRef.current?.record === "issue" ? stationRef.current : null;
    // The main gate: a new chat's first message gets the whole pipeline; a reply, a filled formula and a work order are only
    // corrected and recorded; a task's run and a stage chat are not the gate's.
    const fresh = isFresh(messages, session) && !stationRef.current;
    const gate = task || stageChat.current || order ? undefined : { source, mode: fresh ? ("full" as const) : ("record" as const), picks };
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
      if (to && to !== readTarget()) writeTarget(to);
    }
    const done = send(order ? orderMessage(text, order.id) : text, undefined, route ?? chosen?.id ?? null, undefined, { ...(gate ? { gate } : {}), dirs });
    const query = order ? filedQuery("issue", null, text) : null;
    if (query) setFiling({ query, since: new Date().toISOString().slice(0, 10), n: Date.now() });
    if (order) stationRef.current = null;
    return done;
  };
  /** Accept: the plan becomes work. Only this switches to the working route. */
  const accept = async (m: Message) => {
    if (!working) return;
    // A plan that files issues (a work order, a film's issue and orders) is never accepted from a private chat.
    if (privacyStop({ priv: chatPrivate.current, target: readTarget(), issues: acceptFiles(m.record) })) {
      const line = stopLine("issue", isAr);
      setMessages((all) => [...all, { role: "assistant", text: line, tools: [], live: null, local: true, front: "answer", command: true }]);
      return;
    }
    setRouteId(working.id);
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
  /** Writes a filled prompt into the box, caret at the end, nothing sent; the route is set silently. */
  const writeFilled = (
    text: string,
    route: string | null,
    formula: { id: string; record: string } | null,
    run: { model?: string | null; effort?: string | null } = {},
  ) => {
    stationRef.current = formula;
    setFormulaModel(run.model ?? null);
    setFormulaEffort(run.effort ?? null);
    setFill({ text, focus: true, n: ++fillN.current });
    if (route) setRouteId(route);
  };
  /**
   * The slots a fill gets: the caller's own over the gear's choices (only for a formula of the department the choices
   * belong to), the selected film as `project` and the attached video as `source`. Video is today's `fillSlots` as it was.
   */
  const slotsFor = (id: string, set: Record<string, string>): Record<string, string> => {
    const mine = slotsRef.current;
    if (ctx.dept === "video") return fillSlots(id, set, { project: filmRef.current, source: sourceRef.current, video: mine });
    const own = mine && id.startsWith(`${ctx.dept}.`) ? mine : null;
    return fillSlots(id, { ...own, ...set }, { project: filmRef.current, source: sourceRef.current });
  };
  /** One fill through the station, with the selected film and the attached video handed over as slots; remembers it. */
  const fillWith = async (dept: string, id: string, set: Record<string, string> = {}) => {
    tapRef.current = Date.now();
    const slots = slotsFor(id, set);
    const f = await fillFormula(dept, id, ctx.repo || null, slots, stationFocus(focusRef.current));
    lastFill.current = { id: f.id, set: slots, prompt: f.prompt };
    return f;
  };
  /** A tap: a formula option fills the box with the station's script (no model) and the person presses Send; a quick action writes its brief and refines. */
  const pickOption = async (o: HomeOption) => {
    if (o.logId) {
      void stationLog(ctx.dept, ctx.repo || null, o.logId, "pick");
      saveLog(recordPick(logRef.current, o.logId));
      setHomeLog(logRef.current);
    }
    // An option that opens an app page or runs a tool does it at once (only the pack's own tools; Rust checks the id).
    if (o.kind === "open" && "open" in o) {
      const href = openHref(lang, (o as ScoredOption).open);
      if (href) router.push(href);
      return;
    }
    if (o.kind === "run") {
      void runOption(o);
      return;
    }
    // A tap is a finished choice: it starts at once (the card, the fill, the questions about what is missing, the run).
    if (o.formula) {
      // The station's script is unavailable: the option's own English name goes into the box.
      startRequest({ dept: ctx.dept, formula: o.formula, set: o.set, sentence: o.label, route: o.route, from: "option", fallback: () => writeFilled(o.labelEn, o.route, null) });
      return;
    }
    if (o.prompt?.trim()) {
      // A plain prompt goes through the gate, as a typed message does. If nothing starts, the text is in the box.
      startRequest({ dept: ctx.dept, prompt: o.prompt, sentence: o.label, route: o.route, from: "option" });
      return;
    }
    stationRef.current = null;
    setFill({ text: o.prompt ?? "", focus: true, refine: routes.length > 0 && o.refine, n: ++fillN.current });
    if (o.route && routes.some((r) => r.id === o.route)) setRouteId(o.route);
  };
  /** The pencil: the same fill goes into the box for editing, nothing is sent (what a tap did before it started at once). */
  const editOption = async (o: HomeOption) => {
    stationRef.current = null;
    if (o.formula) {
      try {
        const f = await fillWith(ctx.dept, o.formula, o.set);
        writeFilled(f.prompt, f.route ?? o.route, { id: f.id, record: f.record }, f);
      } catch {
        writeFilled(o.labelEn, o.route, null);
      }
      return;
    }
    setFill({ text: o.prompt ?? "", focus: true, refine: routes.length > 0 && o.refine, n: ++fillN.current });
    if (o.route && routes.some((r) => r.id === o.route)) setRouteId(o.route);
  };
  /** A quick action's tool: runs, then its output comes back into the chat as a result (with a small trace). */
  const runOption = async (o: HomeOption) => {
    if (running) return;
    setRunning(true);
    const t0 = Date.now();
    try {
      const res = await runQuick(ctx.dept, ctx.repo || null, o.logId ?? o.key);
      let trace = traceOptions(emptyTrace(), explainRef.current);
      trace = traceReduce(trace, { kind: "tool", name: "run", summary: o.logId ?? o.key }, t0);
      trace = traceReduce(trace, { kind: "usage", ms: Date.now() - t0 }, Date.now());
      trace = traceReduce(trace, { kind: "done", ok: res.ok, session: null }, Date.now());
      emitChatResult({
        session: null,
        source: ctx.dept,
        title: res.ok ? o.label : `${o.label} · ${t(copy.resultFailed)}`,
        body: res.output.trim() || (res.ok ? t(copy.resultRan) : t(copy.resultFailed)),
        trace,
      });
    } finally {
      setRunning(false);
    }
  };
  const dismissOption = (o: HomeOption) => {
    if (o.logId) {
      void stationLog(ctx.dept, ctx.repo || null, o.logId, "dismiss");
      saveLog(recordDismiss(logRef.current, o.logId, Date.now()));
      setHomeLog(logRef.current);
    }
  };
  /** "Focus here": the text names a repo or block other than the focused one; one tap moves the focus (never silently). */
  const focusHere = (kind: "repo" | "block", term: string) => {
    if (kind === "repo") void ctx.setRepo(term);
    else ctx.setBlock(term);
  };
  /** What the box needs for live spelling, dictation and "focus here". */
  const liveProps = { spell: spellKit, voice: { dept: ctx.dept, repo: ctx.repo, sub: ctx.sub, block: ctx.block }, block: ctx.block, onFocusHere: focusHere };
  startIn.current = {
    isAr,
    dept: ctx.dept,
    repo: ctx.repo,
    repos: ctx.repos,
    packDept: pack?.department ?? null,
    chooseDept: ctx.chooseDept,
    busy: () => busyRef.current,
    messages: () => messagesRef.current,
    setMessages,
    scrollToBottom: () => scrollToBottom(),
    draft,
    setBoxHas,
    slotsFor,
    focus: () => stationFocus(focusRef.current),
    tapped: () => void (tapRef.current = Date.now()),
    remember: (id, slots, prompt) => void (lastFill.current = { id, set: slots, prompt }),
    setStation: (v) => void (stationRef.current = v),
    stage: stageChat,
    task: !!task,
    setSession,
    setFiling,
    send: (prompt, base, route, extra, opts) => send(prompt, base, route, extra, opts),
    sendRouted: (text, source, picks, dirs, route) => sendRouted(text, source, picks, dirs, route),
    routeIds: () => routes.map((r) => r.id),
    planRoute: () => routes.find((r) => r.mode === "plan")?.id ?? null,
    setChatRepo: (repo) => void (chatRepo.current = repo && usableRepo(repo, ctx.local, ctx.profile) ? repo : repo === null ? null : ""),
    setSettingsOpen,
    gear,
    newChat: () => newChatRef.current(),
    fillBox: (text) => setFill({ text, focus: true, n: ++fillN.current }),
  };
  /** Tab: the same fill goes into the box for editing (the panel closes); the person sends it. */
  const draftComposed = async (): Promise<string | null> => {
    const c = gear.composedRef.current;
    if (!c?.formula) return null;
    try {
      const f = await fillWith(ctx.dept, c.formula, c.set);
      stationRef.current = { id: f.id, record: f.record };
      setFormulaModel(f.model);
      setFormulaEffort(f.effort);
      if (f.route ?? c.route) setRouteId((f.route ?? c.route)!);
      void stationLog(ctx.dept, ctx.repo || null, f.id, "pick");
      setSettingsOpen(false);
      return f.prompt;
    } catch {
      return null;
    }
  };

  // ---- one stage of a film, in the chat (no model until the person acts) ----
  const planRoute = routes.find((r) => r.mode === "plan")?.id ?? null;
  const storedSession = (film: string, stage: string): string | null => {
    try {
      return localStorage.getItem(stageSessionKey(film, stage));
    } catch {
      return null;
    }
  };
  /** The stage as a view: the station's, else one built from the film's status (an older kun). */
  const stageView = async (film: string, stage: string): Promise<StageView | null> => {
    const v = parseStage(await stationStage(ctx.dept, film, stage));
    if (v) return v;
    const d = await filmData(film);
    return d ? stageFromStatus(d.film, stage) : null;
  };
  /** Brings a stage into the chat as a local turn. Another stage's (or any other) chat gives way to a new chat first. */
  const openStage = async (film: string, stage: string) => {
    if (busy) return;
    starter.clear();
    const view = await stageView(film, stage);
    if (!view) return;
    const cur = stageChat.current;
    const same = cur?.film === film && cur.stage === stage;
    if (!same) {
      setSession(storedSession(film, stage));
      chatRepo.current = null;
      setResumed(null);
      stationRef.current = null;
      lastFill.current = null;
    }
    stageChat.current = { film, stage, fallback: !!view.fallback };
    if (planRoute) setRouteId(planRoute);
    setLockError(null);
    const turn: Message = { role: "assistant", text: "", tools: [], live: null, local: true, stage: view };
    setMessages((all) => [...(same ? all : []), turn]);
    requestAnimationFrame(() => scrollToBottom());
  };
  /** The discussion: the video agent on the read-only route, formula `video.spec.stage` (an older kun: the stage's own formula). */
  const askStage = async (film: string, stage: string, typed: string | null, fallback = false) => {
    if (busy) return;
    const id = fallback ? stageFormula(stage) : "video.spec.stage";
    try {
      const f = await fillWith(ctx.dept, id, fallback ? { project: film } : { project: film, stage });
      const prompt = typed ? `${f.prompt}\n\n${typed}` : f.prompt;
      stationRef.current = { id: f.id, record: f.record };
      void stationLog(ctx.dept, ctx.repo || null, f.id, "pick");
      const route = (fallback ? planRoute : (f.route ?? planRoute)) ?? null;
      if (route) setRouteId(route);
      stageChat.current = { film, stage, fallback };
      const sentence = typed ?? `${stage} · ${t(copy.discuss)}`;
      await send(prompt, undefined, route, { card: { sentence } }, {
        session: storedSession(film, stage) ?? session,
        title: `${film} · ${stage}`,
        formula: f.id,
        model: familyOf(f.model),
        effort: f.effort,
      });
    } catch {
      // the station's script is unavailable: nothing is sent
    }
  };
  /** Redraws the stage turn at `index` from a fresh read, and tells the strip the ledger changed. */
  const refreshStage = async (index: number, film: string, stage: string) => {
    const view = await stageView(film, stage);
    if (view) setMessages((all) => all.map((m, i) => (i === index ? { ...m, stage: view, text: String(++rev.current) } : m)));
    setRefresh((n) => n + 1);
  };
  /** The wizard's answer: a pick re-locks the stage by script at once; typed text opens the discussion with it. */
  const answerStage = async (index: number, view: StageView, items: Answered[]) => {
    const { set, typed } = splitAnswers(items);
    if (typed) return askStage(view.film, view.stage, typed, view.fallback);
    if (Object.keys(set).length === 0) return;
    try {
      await lockStage(view.film, view.stage, { set });
    } catch {
      // a kun without `produce lock`: the stage turn stays as it was
    }
    await refreshStage(index, view.film, view.stage);
  };
  /** Lock: the discussion's spec is recorded in the ledger, then a fresh stage turn follows. */
  const lockSpec = async (index: number, m: Message) => {
    const spec = m.spec;
    const film = stageChat.current?.film ?? filmRef.current;
    if (!spec || !film) return;
    setLockError(null);
    try {
      await lockStage(film, spec.stage, { spec: JSON.stringify(specFile(spec)) });
    } catch (err) {
      setLockError(String(err instanceof Error ? err.message : err));
      return;
    }
    setMessages((all) => all.map((x, i) => (i === index ? { ...x, spec: null } : x)));
    setRefresh((n) => n + 1);
    await openStage(film, spec.stage);
  };

  /**
   * A station match applied: the department switches silently when the text names another, the formula
   * is filled (no model), its route and record are kept, and the pick is logged. The prompt, or null.
   */
  const applyMatch = async (m: Match & { id: string }): Promise<string | null> => {
    let dept = ctx.dept;
    if (m.dept && m.dept !== ctx.dept && (await ctx.chooseDept(m.dept))) dept = m.dept;
    try {
      const f = await fillWith(dept, m.id, m.set ?? {});
      if (dept !== ctx.dept) carry.current = { dept, route: f.route };
      else if (f.route) setRouteId(f.route);
      stationRef.current = { id: f.id, record: f.record };
      setFormulaModel(f.model);
      setFormulaEffort(f.effort);
      void stationLog(dept, ctx.repo || null, f.id, "pick");
      return f.prompt;
    } catch {
      return null;
    }
  };
  /** ✨: the station's switch first; with an id and enough confidence the formula is filled with no model run. */
  const refineText = async (text: string) => {
    const m = await matchText(ctx.dept, text, ctx.repo || null, stationFocus(focusRef.current));
    if (usableMatch(m)) {
      const prompt = await applyMatch({ ...m, id: m.id });
      if (prompt !== null) return prompt;
      // fall through to the model
    }
    const raw = await refine(text, ctx.repo || null, null, refineFocus(focusRef.current));
    const out = parseRefined(raw, routes.map((r) => r.id));
    if (!out.text) return null;
    stationRef.current = null;
    if (out.route) setRouteId(out.route);
    return out.text;
  };
  /**
   * The composer's live match: the station's formula when it is sure, else kun's route (its skill, agent
   * and tools), else a skill the text names. The route is asked in the same breath as the station; a failure
   * or an older kun (null) just leaves the catalog's chip. Its words ride on any chip so they get underlined.
   */
  const probe = async (text: string): Promise<Chip | null> => {
    const n = ++probeN.current;
    const [m, route] = await Promise.all([
      matchText(ctx.dept, text, ctx.repo || null, stationFocus(focusRef.current)),
      routePreview(text, ctx.dept, ctx.repo || null).catch(() => null),
    ]);
    if (n !== probeN.current) return null;
    if (usableMatch(m)) {
      const meta = formulaList.list.find((f) => f.id === m.id);
      const label = (meta && (isAr ? meta.label_ar || meta.label_en : meta.label_en || meta.label_ar)) || m.id;
      return { kind: "formula", forText: text, id: m.id, label, facts: chipFacts(m.set), match: { ...m, id: m.id }, words: route?.words };
    }
    const fromRoute = routeChip(text, route, (name) => t(copy.chipAgent).replace("{name}", name), hidden ?? []);
    if (fromRoute) return fromRoute;
    const top = skillMatches(text)[0];
    return top ? { kind: "skill", forText: text, name: top.name } : null;
  };
  /** Tab on the chip: the station's script fills the box (no model). */
  const acceptChip = async (c: Extract<Chip, { kind: "formula" }>, sent: { text: string; dirs: string[] }): Promise<string | null> => {
    // The chip is a match the station is sure of: it starts like a tap (the box keeps nothing; its words come back if nothing starts).
    const typedWords = draft.current;
    const sp = splitReferences(sent.text);
    // The box is emptied now (a chat that is already open keeps its box); the words come back if nothing starts.
    setFill({ text: "", focus: false, n: ++fillN.current });
    startRequest({
      dept: c.match.dept || ctx.dept,
      formula: c.match.id,
      set: c.match.set ?? {},
      sentence: typedWords.trim() || c.label,
      from: "chip",
      refs: sp?.block,
      dirs: sent.dirs,
      words: typedWords.trim(),
      // The words come back with their References block: the attachments are not lost.
      fallback: () => setFill({ text: sent.text, focus: true, n: ++fillN.current }),
      refused: () => setFill({ text: sent.text, focus: true, n: ++fillN.current }),
    });
    return null;
  };
  const dismissChip = (c: Chip) => {
    if (c.kind === "formula") void stationLog(ctx.dept, ctx.repo || null, c.id, "dismiss");
  };
  /** A formula chosen from the "/" menu: filled with no slots, so the open ones are for the person. */
  const pickFormula = async (id: string): Promise<string | null> => {
    try {
      const f = await fillWith(ctx.dept, id);
      if (f.route) setRouteId(f.route);
      stationRef.current = { id: f.id, record: f.record };
      setFormulaModel(f.model);
      setFormulaEffort(f.effort);
      void stationLog(ctx.dept, ctx.repo || null, id, "pick");
      return f.prompt;
    } catch {
      return null;
    }
  };
  /**
   * A video attached through + → Videos is the film's source: later fills carry it, and a formula already in the box
   * (untouched) is filled again with it, which only changes the box when the formula has a `source` slot.
   */
  const attachVideo = async (path: string) => {
    sourceRef.current = path;
    const last = lastFill.current;
    if (!last || stationRef.current?.id !== last.id || draft.current !== last.prompt) return;
    try {
      const f = await fillFormula(ctx.dept, last.id, ctx.repo || null, slotsFor(last.id, { ...last.set, source: path }), stationFocus(focusRef.current));
      if (f.prompt === last.prompt) return;
      lastFill.current = { id: f.id, set: { ...last.set, source: path }, prompt: f.prompt };
      setFill({ text: f.prompt, focus: false, n: ++fillN.current });
    } catch {
      // the box keeps what it has; the next fill carries the source
    }
  };
  /** A command and its reply, written locally: no model runs, and the next message is still a chat's first. */
  const say = (typed: string, body: string) => {
    setMessages((all) => [
      ...all,
      { role: "user", text: typed, tools: [], live: null, local: true, front: "answer", command: true },
      { role: "assistant", text: body, tools: [], live: null, local: true, front: "answer", command: true },
    ]);
    requestAnimationFrame(() => scrollToBottom());
  };
  /**
   * `/ask`: one run on another agent or seat, as its own pair of turns. It moves nothing of this chat: not the target, the
   * session, the department or the title (the run is given its own target and no session). The answer waits as data for the
   * chat's next normal turn.
   */
  const runAsk = async (typed: string, row: { target: string; name: string }, prompt: string, dirs: string[] = []) => {
    if (busy) return;
    // A private chat asks Kun or Claude only: stopped before anything starts, the words stay in the turn.
    const priv = answerPrivate(hasCrm(typed), chatPrivate.current);
    const stop = privacyStop({ priv, command: "ask", askTarget: row.target, target: readTarget() });
    if (stop) return say(typed, stopLine(stop, isAr));
    if (priv) markPrivate();
    const id = crypto.randomUUID();
    rememberJob(busJobs.current, id);
    setJobId(id);
    setMessages((all) => [
      ...all,
      { role: "user", text: typed, tools: [], live: null, local: true, front: "answer", command: true, dirs: dirs.length ? dirs : undefined, ...(row.target.startsWith("seat:") && localRefs(typed).length ? { seatPath: true } : {}), ...(priv ? { private: true } : {}) },
      { role: "assistant", text: "", tools: [], live: null, streaming: true, local: true, front: "answer", command: true },
    ]);
    requestAnimationFrame(() => scrollToBottom());
    const from = row.target === KUN ? "kun" : row.target.slice(row.target.indexOf(":") + 1);
    let answer = "";
    let ok = false;
    let failure: string | null = null;
    let wasPrivate = false;
    let stopped = false;
    const settle = (m: Message): Message => (m.live ? { ...m, tools: [...m.tools, m.live], live: null } : m);
    try {
      await ask(prompt, { jobId: id, session: null, repo: ctx.repo || null, department: sessionDept.current, target: row.target, dirs: mergeDirs(chatDirs.current, dirs), private: priv }, (e) => {
        if (e.kind === "route") wasPrivate = e.data_class === "private";
        if (e.kind === "text") {
          answer = answer ? `${answer}\n\n${e.text}` : e.text;
          patchLast((m) => ({ ...settle(m), text: answer }));
        } else if (e.kind === "tool") patchLast((m) => ({ ...settle(m), live: e.name }));
        else if (e.kind === "done") {
          ok = e.ok;
          if (e.ok && e.result) answer = e.result;
          if (e.result === "stopped" && !e.ok) stopped = true;
          if (!e.ok && e.result !== "stopped") failure = e.result || fillText(t(commandCopy.askFailed), { name: row.name });
        } else if (e.kind === "error") failure = e.message;
      });
    } catch (err) {
      failure = String(err instanceof Error ? err.message : err);
    } finally {
      const text = parseTurn(answer).prose || answer;
      if (stoppedRef.current.delete(id)) stopped = true;
      if (ok && !failure && !stopped && answer.trim()) busAnswers.current = addBusAnswer(busAnswers.current, { from, text: answer, private: answerPrivate(wasPrivate, priv) });
      patchLast((m) => ({
        ...settle(m),
        streaming: false,
        live: null,
        text: stopped ? [text, t(commandCopy.stopped)].filter(Boolean).join("\n\n") : ok && !failure ? `${text}\n\n${fillText(t(commandCopy.askFrom), { name: row.name })}` : text,
        error: failure ?? undefined,
      }));
      setJobId(null);
    }
  };
  /**
   * `/image`: one picture through a seat, as its own pair of turns like `/ask`: nothing of the chat moves. The chat's department
   * goes along (Rust refuses a private one). It can take minutes: the turn shows a quiet working line and the normal Stop.
   * The file's path is queued as data for the next normal turn, so the agent can use the picture.
   */
  const runImage = async (typed: string, spec: { seat: string | null; ratio: string | null; prompt: string }) => {
    if (busy) return;
    // A picture goes through an outside seat: never from a private chat.
    const stop = privacyStop({ priv: answerPrivate(hasCrm(typed), chatPrivate.current), command: "image", target: readTarget() });
    if (stop) return say(typed, stopLine(stop, isAr));
    const id = crypto.randomUUID();
    imageJob.current = id;
    setJobId(id);
    setMessages((all) => [
      ...all,
      { role: "user", text: typed, tools: [], live: null, local: true, front: "answer", command: true },
      { role: "assistant", text: "", tools: [], live: t(commandCopy.imageWorking), streaming: true, local: true, front: "answer", command: true },
    ]);
    requestAnimationFrame(() => scrollToBottom());
    let outcome: Awaited<ReturnType<typeof busImage>> | null = null;
    let failure: string | null = null;
    try {
      outcome = await busImage({ jobId: id, prompt: spec.prompt, seat: spec.seat, ratio: spec.ratio, department: sessionDept.current ?? ctx.dept, repo: ctx.repo || null, private: chatPrivate.current });
    } catch (err) {
      failure = String(err instanceof Error ? err.message : err);
    } finally {
      const stopped = stoppedRef.current.delete(id);
      imageJob.current = null;
      const file = outcome?.ok && outcome.file ? outcome.file : null;
      if (file && !stopped) {
        busAnswers.current = addBusAnswer(busAnswers.current, {
          from: outcome!.seat || "image",
          text: fillText(commandCopy.imageLine.en, { seat: outcome!.seat || "image", prompt: spec.prompt.slice(0, 200), file }),
        });
      }
      patchLast((m) => ({
        ...m,
        streaming: false,
        live: null,
        text: stopped ? t(commandCopy.stopped) : file ? fillText(t(commandCopy.imageDone), { seat: outcome!.seat || "image" }) : "",
        files: file && !stopped ? [file] : undefined,
        error: stopped || file ? undefined : (failure ?? outcome?.error ?? t(commandCopy.imageFailed)),
      }));
      setJobId(null);
    }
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
        if (m.kind === "pick" && m.row.target !== current) writeTarget(m.row.target);
        return say(typed, commandReply.agent(env, cmd.arg, m));
      }
      case "ask": {
        const list = commandReply.agent(env, "", null).split("\n").slice(1).join("\n");
        if (!cmd.arg) return say(typed, `${commandReply.usage(isAr, availableCommands(snap.toolIds).find((c) => c.name === "ask")!)}\n${list}`);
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
  /**
   * Enter: in a new chat, a sentence the switch matches fills the box with the formula (the next Enter sends it);
   * anything else, a filled formula and any reply in a running chat send.
   */
  /** Whether a typed message may be sent in this chat (null) or stops first; `cmd` is the chat command it starts, when it does. */
  const privateStopFor = (text: string, cmd: ParsedCommand | null, withCrm = false): PrivacyStop => {
    const priv = answerPrivate(withCrm || hasCrm(text), chatPrivate.current);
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
  const submitText = async (text: string, source: GateSource = "typed", dirs: string[] = []) => {
    // A chat command is answered here, before the stage chat, the formula match, the gate and the front layer: no model runs.
    // Anything else that starts with a slash goes on exactly as before (skills keep working).
    const cmd = parseCommand(text, cmdData.snap.toolIds);
    // A private chat (a CRM record in it) stops here, before a target moves or a run starts; the words stay in the turn.
    const stop = privateStopFor(text, cmd);
    if (stop && !busy) return say(text.trim(), stopLine(stop, isAr));
    if (cmd && !busy) return void runCommand(cmd, text.trim(), undefined, dirs);
    // A draft is attached: this message is the change asked of Kun, never the agent's.
    const toKun = routeRefine(text, getRefineTarget(), ctx.dept);
    if (toKun.kind !== "agent" && !busy) return void sendRefine(text, toKun.kind === "refine" ? toKun.body : null);
    // What was picked from the options goes with this message; the box is emptied right after, which starts the next one clean.
    const picks = hintState.current.picks;
    // A first typed reply in a stage chat opens that stage's discussion (the agent has not been told the stage yet).
    const sc = stageChat.current;
    if (sc && !busy && !messages.some((m) => m.role === "assistant" && !m.local)) return void askStage(sc.film, sc.stage, text, sc.fallback);
    if (!busy && messages.every((m) => m.command) && !stationRef.current) {
      const m = await matchText(ctx.dept, readable(text).text, ctx.repo || null, stationFocus(focusRef.current));
      if (usableMatch(m)) {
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
  /** A held work order's Submit: clear the box, or put the caret in it to ask for the summary line. */
  const afterSubmit = () => setFill({ text: "", focus: false, n: ++fillN.current });
  const askSummary = () => setFill({ text: draft.current, focus: true, n: ++fillN.current });
  /** The question card docks in the composer's slot while the last turn is asking. */
  const openQuestions = lastTurn?.role === "assistant" && !!lastTurn.asked && !busy && !lastTurn.streaming ? lastTurn.asked : null;
  /** The route the wizard's reply runs on: the turn that asked (the plan route), so the session carries on. */
  const asking = lastTurn?.route ?? chosen?.id ?? null;
  /** Submit: the answers go back into the same session at once. */
  const answerWizard = (items: Answered[]) => void send(answersMessage(items), undefined, asking, { answers: items });
  /** Cancel / Esc: the run is told to go on with sensible defaults. */
  const declineWizard = () => void send(DECLINED_MESSAGE, undefined, asking, { declined: true });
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

  return (
    <div className="flex h-full flex-col overflow-x-clip">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="relative flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
        >
          {empty ? (
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center gap-8 px-6 pb-[12vh] pt-20 lg:px-10 lg:pt-24">
              <div className="text-center">
                <h1
                  className={`text-balance font-display font-bold leading-snug ${isAr ? "text-3xl sm:text-4xl" : "text-xl tracking-tight sm:text-2xl"}`}
                >
                  {greeting(isAr)}
                </h1>
                {resumed && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    {t(copy.continuing)}: {resumed}
                  </p>
                )}
              </div>
              <div className="w-full" onFocusCapture={() => warmer.current?.()} onKeyDownCapture={() => warmer.current?.()}>
                <Composer
                  settings={settingsProp}
                  lang={lang}
                  onSend={(text, source, dirs) => void submitText(text, source, dirs)}
                  canSend={canSend}
                  onStop={stopJob}
                  busy={busy}
                  initialText={addressAction(prompt)?.text}
                  fill={fill}
                  repo={ctx.repo}
                  onRefine={routes.length ? refineText : undefined}
                  ghost={ghost}
                  hint={hint}
                  onPickOption={onPickOption}
                  onSkipSlot={onSkipSlot}
                  onIntent={setIntentView}
                  intentControl={intentControl}
                  onDraft={onDraft}
                  onProbe={probe}
                  onAcceptChip={acceptChip}
                  onDismissChip={dismissChip}
                  skillMatches={skillMatches}
                  slashEntries={slashEntries}
                  commandTools={cmdData.snap.toolIds}
                  commandArgs={commandArgs}
                  modelPicker={modelPicker}
                  menuPlacement="over"
                  onCommandOpen={onCommandOpen}
                  onPickFormula={pickFormula}
                  onAttachVideo={(p) => void attachVideo(p)}
                  plus={gear.plus}
                  onOpenSource={gear.openSource}
                  chip={refineChip}
                  {...liveProps}
                  autoFocus
                />
                {contextLine}
                {task && !privChat && (
                  <SubmitWork lang={lang} task={task} draft={() => draft.current} onDone={afterSubmit} onAskSummary={askSummary} />
                )}
              </div>
              {!settingsOpen && <RequestCards lang={lang} />}
              {!settingsOpen && (
              <Suggestions
                options={intentList ?? options}
                isAr={isAr}
                onPick={(o) => {
                  // The options of the detail the box asks: the box writes them in (and keeps the caret).
                  if (o.transient) return void intentControl.current?.pick(intentList?.findIndex((r) => r.key === o.key) ?? -1);
                  const item = turnByKey.get(o.key);
                  void (item ? pickTurn(item) : pickOption(o));
                }}
                onDismiss={(o) => (o.transient ? intentControl.current?.skip() : dismissOption(o))}
                onEdit={(o) => {
                  const item = turnByKey.get(o.key);
                  void (item ? pickTurn(item, true) : editOption(o));
                }}
                disabled={busy || running}
                highlighted={intentList ? intentView!.highlighted : null}
                listId={intentList ? intentView!.listId : undefined}
              />
              )}
            </div>
          ) : (
            <ol className="mx-auto w-full max-w-3xl list-none space-y-7 px-6 pb-8 pt-20 lg:px-10 lg:pt-24">
              {messages.map((m, i) => {
                if (m.role === "user" && m.declined) return <DeclinedLine key={i} text={t(copy.wizDeclined)} />;
                if (m.role === "user" && (m.answers?.length || isAnswersMessage(m.text)))
                  return <AnswerBlock key={i} isAr={isAr} lines={m.answers?.length ? m.answers : parseAnswers(m.text)} />;
                if (m.role === "user" && m.card) {
                  const line = <RequestLine key={i} sentence={m.card.sentence} prompt={m.text} isAr={isAr} />;
                  // Esc closed the questions: the card stays, with Continue. Nothing has started.
                  if (startView.phase !== "paused" || i !== cardAt.current) return line;
                  return (
                    <Fragment key={i}>
                      {line}
                      <li className="flex items-center justify-end gap-3 text-sm text-muted-foreground">
                        <span>{t(copy.startPaused)}</span>
                        <button type="button" onClick={() => starter.resume()} className="rounded-full bg-foreground px-3 py-1 font-medium text-background hover:bg-foreground/85">
                          {t(copy.startContinue)}
                        </button>
                      </li>
                    </Fragment>
                  );
                }
                if (m.role === "assistant" && m.stage) {
                  const view = m.stage;
                  return (
                    <StageTurn
                      key={`${i}.${m.text}`}
                      view={view}
                      active={i === lastIdx && !busy}
                      isAr={isAr}
                      onAnswer={(items) => void answerStage(i, view, items)}
                      onDiscuss={() => void askStage(view.film, view.stage, null, view.fallback)}
                    />
                  );
                }
                if (m.role === "assistant" && m.result) {
                  return (
                    <AgentTurn key={i}>
                      <p dir="auto" className="text-sm text-muted-foreground">
                        {t(copy.resultFrom).replace("{source}", m.result.source)}
                        {m.result.title ? ` · ${m.result.title}` : ""}
                      </p>
                      {m.text && <Prose text={m.text} />}
                      <TraceFold trace={m.trace} isAr={isAr} />
                    </AgentTurn>
                  );
                }
                const note = splitNote(m.streaming ? hideBlocks(m.text) : m.text);
                return m.role === "user" ? (
                  <Fragment key={i}>
                    <UserTurn text={m.text} first={startsFolded(i)} isAr={isAr} />
                    {m.seatPath && (
                      <li className="px-1 text-xs text-muted-foreground" dir="auto">
                        {t(mentionCopy.seatPaths)}
                      </li>
                    )}
                  </Fragment>
                ) : (
                  <AgentTurn
                    key={i}
                    steps={
                      <ActivityRows done={m.tools} live={m.live} isAr={isAr} />
                    }
                  >
                    {note.note && (
                      <p dir="auto" className="flex items-start gap-2 text-sm text-muted-foreground">
                        <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                        <span>{note.note}</span>
                      </p>
                    )}
                    {note.rest && <Prose text={note.rest} />}
                    {m.files?.length ? <Pictures files={m.files} isAr={isAr} /> : null}
                    {m.error && (
                      <p
                        role="alert"
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-destructive"
                      >
                        <span dir="auto">{m.error}</span>
                        {i === lastIdx && !busy && (
                          <button
                            type="button"
                            onClick={retry}
                            className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 font-medium text-foreground transition-colors hover:bg-muted/70"
                          >
                            <RotateCcwIcon className="size-3.5" aria-hidden />
                            {t(copy.retry)}
                          </button>
                        )}
                        {i === lastIdx && !busy && m.failKind && m.failKind !== "private" && (
                          <button
                            type="button"
                            onClick={sendToKun}
                            className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 font-medium text-foreground transition-colors hover:bg-muted/70"
                          >
                            {t(copy.useKun)}
                          </button>
                        )}
                      </p>
                    )}
                    {m.streaming && <ClaudeStatus isAr={isAr} seed={String(i)} onStop={stopJob} />}
                    {m.planBlock && !m.streaming && <PlanCard plan={m.planBlock} isAr={isAr} />}
                    {m.remember && !privChat && !m.streaming && <RememberCard fact={m.remember} isAr={isAr} department={ctx.dept} />}
                    {m.spec && !m.streaming && (
                      <SpecCard
                        spec={m.spec}
                        isAr={isAr}
                        canLock={i === lastIdx && !busy}
                        error={i === lastIdx ? lockError : null}
                        onLock={() => void lockSpec(i, m)}
                      />
                    )}
                    {!m.streaming && m.text && !m.error && (
                      <TurnActions text={m.text} isAr={isAr} />
                    )}
                    {!m.streaming && <TraceFold trace={m.trace} isAr={isAr} />}
                    {/* Under the latest answer: carry this chat into a code agent's terminal. A private department offers Claude Code only, and so does a department whose pack has not been read yet. */}
                    {i === lastIdx && !busy && !m.streaming && m.text && !m.error && !m.local && (
                      // its own line: the closed control is an inline button and would sit against Accept
                      <div>
                        <ContinueIn
                          lang={lang}
                          turns={messages.filter((x) => !x.local && x.text.trim()).map((x) => ({ role: x.role, text: x.text }))}
                          privateChat={pack?.data !== "own" || privChat}
                          session={session}
                          task={task}
                        />
                        {/* A plan becomes GitHub issues: a private chat (customers, money, people) is never offered it. */}
                        {i === lastIdx && splitOk && !privChat && firstUserText && planWorthy(firstUserText, firstScores) && !splitOpen && (
                          <button
                            type="button"
                            className="ms-4 shrink-0 whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground"
                            onClick={() => setSplitOpen(true)}
                          >
                            {isAr ? gabrielCopy.split.ar : gabrielCopy.split.en}
                          </button>
                        )}
                      </div>
                    )}
                    {i === firstAnswerIndex && !m.streaming && splitOpen && splitOk && !privChat && firstUserText && (
                      <SplitPlanCard ask={firstUserText} repo={ctx.repo || null} lang={lang} onCancel={() => setSplitOpen(false)} />
                    )}
                    {m.front === "split" && !privChat && !m.streaming && messages[i - 1]?.text && (
                      <SplitPlanCard
                        ask={messages[i - 1]!.text}
                        repo={ctx.repo || null}
                        lang={lang}
                        onCancel={() => {
                          // Nothing ran: both turns go and the words return to the box (above anything typed since). Sent again as they are, they run as a normal chat.
                          const words = messages[i - 1]!.text.trim();
                          const typedSince = draft.current.trim();
                          frontSkip.current = words;
                          setMessages((all) => all.filter((_, n) => n !== i && n !== i - 1));
                          setFill({ text: typedSince && typedSince !== words ? `${words}\n\n${typedSince}` : words, focus: true, n: ++fillN.current });
                        }}
                      />
                    )}
                    {i === lastIdx && filing && (
                      <FiledCheck
                        key={filing.n}
                        lang={lang}
                        query={filing.query}
                        since={filing.since}
                        busy={busy}
                        onAskAgain={() => !privChat && void send(FILE_AGAIN, undefined, working?.id ?? null)}
                      />
                    )}
                    {showAccept({
                      ranInPlan: !!m.plan,
                      last: i === lastIdx,
                      busy,
                      streaming: !!m.streaming,
                      hasText: !!m.text,
                      asking: !!m.asked,
                      failed: !!m.error,
                      hasWorkingRoute: !!working,
                      lockInstead: !!m.spec || m.formula === "video.spec.stage",
                    }) && (
                      <button
                        type="button"
                        onClick={() => void accept(m)}
                        className="inline-flex items-center rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition-colors hover:bg-foreground/85"
                      >
                        {t(copy.acceptPlan)}
                      </button>
                    )}
                  </AgentTurn>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      {!empty && (
        <div className="relative mx-auto w-full max-w-3xl px-6 pb-[max(env(safe-area-inset-bottom),20px)] lg:px-10 lg:pb-8">
          {startView.phase === "asking" && startView.pending && (
            <div className="pb-1 max-sm:-mx-2">
              <Wizard
                key={`start.${startView.pending.sentence}.${startView.pending.shown.length}`}
                questions={startView.pending.asks}
                initial={startView.pending.initial}
                isAr={isAr}
                submitLabel={t(copy.startRun)}
                onSubmit={(items) => void starter.answer(items)}
                onCancel={() => starter.pause()}
                onSkip={() => void starter.skip()}
                onBack={startView.pending.req.from === "gear" ? () => starter.back() : undefined}
              />
            </div>
          )}
          {openQuestions && (
            <div className="pb-1 max-sm:-mx-2">
              <Wizard key={`${messages.length}.${lastTurn?.text.length}`} questions={openQuestions} isAr={isAr} onSubmit={answerWizard} onCancel={declineWizard} />
            </div>
          )}
          {/* The composer stays mounted (its draft survives) but out of sight while the card is open. */}
          <div className={openQuestions || startView.phase === "asking" ? "hidden" : undefined}>
          {away && (
            <button
              type="button"
              onClick={() => scrollToBottom()}
              aria-label={t(copy.scrollDown)}
              className="absolute -top-14 start-1/2 flex size-10 -translate-x-1/2 items-center justify-center rounded-full border border-border/60 bg-background shadow-[0_2px_10px_rgba(0,0,0,0.12)] rtl:translate-x-1/2"
            >
              <ArrowDownIcon className="size-5" aria-hidden />
            </button>
          )}
          <Composer
            settings={settingsProp}
            lang={lang}
            onSend={(text, source, dirs) => void submitText(text, source, dirs)}
                  canSend={canSend}
            onStop={stopJob}
            busy={busy}
            fill={fill}
            repo={ctx.repo}
            onRefine={routes.length ? refineText : undefined}
                  ghost={ghost}
            onDraft={onDraft}
            onProbe={probe}
            onAcceptChip={acceptChip}
            onDismissChip={dismissChip}
            skillMatches={skillMatches}
            slashEntries={slashEntries}
            commandTools={cmdData.snap.toolIds}
            commandArgs={commandArgs}
            modelPicker={modelPicker}
            menuPlacement="flow"
            next={suggested.next}
            onNextUsed={suggested.used}
            onMenuFlow={keepEnd}
            onCommandOpen={onCommandOpen}
            onPickFormula={pickFormula}
            onAttachVideo={(p) => void attachVideo(p)}
            plus={gear.plus}
            onOpenSource={gear.openSource}
            chip={refineChip}
            {...liveProps}
            autoFocus
          />
          {contextLine}
          {task && !privChat && (
            <SubmitWork lang={lang} task={task} draft={() => draft.current} onDone={afterSubmit} onAskSummary={askSummary} />
          )}
          <div className="h-3" aria-hidden />
          </div>
        </div>
      )}
    </div>
  );
}
