"use client";

// chat — the chat's own state, refs and first hooks: the context, the turn, the start controller, the box and the run's flags
import { useChatLane } from "./use-chat-lane";
import type { Board, BoardSprint, PackInfo, Route } from "../pack/types";
import type { BoardAll } from "./score";
import type { BusAnswer } from "./bus-pure";
import type { CategoryFile, GatePack, Vocab } from "../gate/types";
import type { ChatResult } from "./result";
import { EMPTY_HINT_STATE, type HintState } from "../intent/hint";
import { EMPTY_LOG, type HomeLog } from "./home-log";
import { type Family, familyOf } from "./model-pure";
import type { Fill } from "./composer";
import type { IntentControl, IntentView } from "../intent/types";
import { KUN, readPick } from "./target-pure";
import { isPolicyOpen } from "./private-pure";
import type { Message } from "./message";
import { type StartInputs, useStart } from "./use-start";
import type { TeamResponse } from "../network/types";
import { detectSources, sameList, typedTerms } from "./home-ctx";
import { getTeam } from "../network/actions";
import { tr } from "./config";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCommandData } from "./use-command-data";
import { useDeptHealth } from "../pack/health";
import { useFlags } from "./use-flags";
import { useInMachine } from "../shell/content";
import { useReadAloud } from "../menu/use-read-aloud";
import { useReady } from "./use-ready";
import { useRouter } from "next/navigation";
import { useTargetRows } from "./use-target-rows";
import { useTurn } from "../turn/use-turn";
import { useWorkingContext } from "./context";
import { warmCards } from "./chat-cards";
import { whenIdle } from "@/lib/idle";
import { droppedDraft, note } from "../intent/doing-pure";
import type { useGear } from "../gear/content";
import type { Locale } from "@/components/local/config";
import type { ReadItem } from "../pack/types";

export interface ChatProps {
  lang: Locale;
  session?: string;
  /** What a session the app does not remember (one begun in a terminal) is called: its first prompt. */
  title?: string;
  prompt?: string;
  /** A started task (`databayt/<repo>#<n>`): its runs get TASK.md and the task's repos. */
  task?: string;
  /** A saved seat conversation opened from Sessions: the seat's id and the thread's. */
  seat?: string;
  thread?: string;
}

export function useChatState(props: ChatProps) {
  const { lang, session: resume, title: resumeTitle, prompt, task } = props;
  const seatOpen = props.seat && props.thread ? { seat: props.seat, thread: props.thread } : null;
  // Filled by the gear's hook below: `send` reads the gear through it, so it can sit above the gear.
  const late = {} as { gear: ReturnType<typeof useGear> };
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
  /**
   * The sentence reader's list for the draft (`match.read`), kept under the department the probe ran in. State, not a ref:
   * the vector re-ranks when it arrives. `chatFill.probe` writes it; `useChatVector` reads it for a non-empty box only.
   */
  const [readList, setReadList] = useState<{ dept: string; items: ReadItem[] }>({ dept: "", items: [] });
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
  /** The most the box held since it was last empty: a draft taken back letter by letter is still one attempt. */
  const longest = useRef("");
  /** What the box remembers while a first message is written: the options picked, the details passed over, the free text asked. */
  const hintState = useRef<HintState>(EMPTY_HINT_STATE);
  /** The options under the box while it asks for a detail (the composer reports them), and how the rows reach back into it. */
  const [intentView, setIntentView] = useState<IntentView | null>(null);
  const intentControl = useRef<IntentControl | null>(null);
  const detectRef = useRef<ReturnType<typeof detectSources> | null>(null);
  const onDraft = useCallback((text: string) => {
    const left = droppedDraft(longest.current, text);
    if (left) note("dropped", left);
    longest.current = !text.trim() ? "" : text.length > longest.current.length ? text : longest.current;
    draft.current = text;
    setBoxHas(text.trim().length > 0);
    // An empty box starts the message again: nothing picked, nothing passed over.
    if (!text.trim()) hintState.current = EMPTY_HINT_STATE;
    // Emptying the box also drops an Edit: the next message is new, not a replacement.
    if (!text.trim()) editAt.current = null;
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
  const intent = useChatLane();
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
  /** The same fact whatever the data policy says: Rust keeps it with the session, so closing the policy protects this chat again. */
  const chatCites = useRef(false);
  const [citesChat, setCitesChat] = useState(false);
  const [privChat, setPrivChat] = useState(false);
  const markPrivate = useCallback(() => {
    chatCites.current = true;
    setCitesChat(true);
    if (isPolicyOpen()) return;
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
  /** Edit: the index of the user turn whose words are back in the box. The next send replaces that turn and its answer. */
  const editAt = useRef<number | null>(null);
  return {
    lang, resume, seatOpen, resumeTitle, prompt, task, late, isAr, t, router, inApp, pack, setPack, ctx, health, turn,
    messages, setMessages, messagesRef, longest, boxHas, setBoxHas, teamRef, awareIn, startIn, flags, readAskFirst, starter,
    startView, cardAt, startRequest, startGear, autoStart, filing, setFiling, session, setSession, firstScores,
    setFirstScores, splitOpen, setSplitOpen, firstDept, setFirstDept, splitOk, setSplitOk, targetRows, ready,
    cmdData, resumed, setResumed, jobId, setJobId, speakReplies, fill, setFill, boardAll, setBoardAll, board,
    setBoard, target, setTarget, pickNow, setPickNow, vocab, setVocab, gateKit, setGateKit, typed, setTyped,
    typedTimer, rejected, readList, setReadList, homeLog, setHomeLog, logRef, bumpedFor, explainRef, running, setRunning, pendingResults,
    sprintOf, setSprintOf, stationRef, carry, draft, hintState, intentView, setIntentView, intentControl, detectRef,
    onDraft, routeId, setRouteId, fillN, formulaModel, setFormulaModel, formulaEffort, setFormulaEffort, runModel,
    filmRef, settingsOpen, setSettingsOpen, refresh, setRefresh, stageChat, rev, lockError, setLockError,
    toggleSettings, onFilm, sourceRef, slotsRef, onSettings, lastFill, tapRef, speakRef, pinned, setPinned,
    sessionDept, sessionCtx, stoppedRef, isArRef, busAnswers, chatDirs, chatRepo, chatPrivate, chatCites, citesChat, setCitesChat, privChat, setPrivChat,
    markPrivate, busJobs, imageJob, lastRunLane, frontSkip, editAt, intent,
  };
}
