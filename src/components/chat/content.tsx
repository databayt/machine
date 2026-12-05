"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { whenIdle } from "@/lib/idle";
import { ArrowDownIcon, InfoIcon, RotateCcwIcon } from "lucide-react";

import type { Locale } from "@/components/local/config";
import type { Event } from "../driver/types";
import { board as loadBoard, fill as fillFormula, formulas as loadFormulas, matchText, packInfo, stationLog, stationStage } from "../pack/actions";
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
import { gateFinish, gatePool, prepare, speakReplyIfAvailable } from "../gate/actions";
import { complete, topPrompts } from "../gate/pool-pure";
import { speakSummary } from "../gate/pure";
import type { GateSource, Outcome, PoolEntry } from "../gate/types";
import { acceptMessage, FILE_AGAIN, filedQuery, orderMessage, showAccept, workingRoute } from "./accept";
import { hideBlocks, parseTurn, planFile, specFile } from "./block-pure";
import { ask, refine, stop } from "./actions";
import { splitNote } from "./activity-pure";
import { type Answered, DECLINED_MESSAGE, answersMessage, isAnswersMessage, parseAnswers } from "./ask-pure";
import type { Message } from "./message";
import { type Family, familyOf } from "./model-pure";
import { Composer, type Fill } from "./composer";
import { useGear } from "../gear/content";
import { filmData, lockStage, savePlan } from "../production/actions";
import { fillSlots, stageFormula } from "../production/pure";
import { type StageView, parseStage, splitAnswers, stageFromStatus, stageSessionKey } from "./stage-pure";
import { startsFolded } from "./clamp-pure";
import { detectBlock, shortTitle } from "./block-name";
import { ContextLine, useWorkingContext } from "./context";
import { copy as gabrielCopy } from "../gabriel/config";
import { planWorthy } from "../gabriel/pure";
import { mentionTarget, readTarget, writeTarget } from "./target-pure";
import { useTargetRows } from "./use-target-rows";
import { copy, greeting, tr } from "./config";
import { type Chip, type SlashEntry, chipFacts, matchSkills, packIds, routeChip } from "./keywords";
import { type Focus, focusIssue, focusKey, refineFocus, stationFocus } from "./focus";
import { type HomeOption, mergeHome, optionsFromBoard, optionsFromQuick, usableMatch } from "./options";
import { parseRefined } from "./refine";
import { Suggestions } from "./suggestions";
import type { TurnItem } from "../turn/pure";
import { useTurn } from "../turn/use-turn";
import { checkNow, registerMachine } from "../network/actions";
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
  const [resumed, setResumed] = useState<string | null>(resumeTitle ?? null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [speakReplies] = useReadAloud();
  /** The brief an option or ✨ writes into the home composer. */
  const [fill, setFill] = useState<Fill | null>(null);
  /** The station's departure board for the department and repo (the key says whose it is). */
  const [board, setBoard] = useState<{ key: string; base: string; value: Board } | null>(null);
  /** The sprint the last board of a department and repo printed: the open issue of the person's own task is read from it. */
  const [sprintOf, setSprintOf] = useState<{ base: string; sprint: BoardSprint | null }>({ base: "", sprint: null });
  /** The formula the box was last filled from: its `record` says what accepting the plan creates. */
  const stationRef = useRef<{ id: string; record: string } | null>(null);
  /** A route to keep across the silent department switch ✨ may make. */
  const carry = useRef<{ dept: string; route: string | null } | null>(null);
  /** The composer's text, for a held task's Submit. */
  const draft = useRef("");
  const onDraft = useCallback((text: string) => {
    draft.current = text;
  }, []);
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
    return [...formulas, ...skills.sort((a, b) => a.group - b.group || a.name.localeCompare(b.name))];
  }, [formulaList, catalog, ctx.dept, hidden, isAr]);

  const routes = pinned?.routes ?? pack?.routes ?? [];
  const base = `${ctx.dept}|${ctx.repo}`;
  const level = health.health?.level ?? "none";
  // The person's focus: the tab's sub-department, the repo's block and the open issue (the started task, else their own
  // open sprint task). The sprint comes from the board itself, so it is read from the last board of this department and
  // repo and the board is asked again only when the issue reference really changes: no loop.
  const issueIn = useMemo(
    () => focusIssue({ task, sprint: sprintOf.base === base ? sprintOf.sprint : null, login: ctx.profile?.login, dept: ctx.dept }),
    [task, sprintOf, base, ctx.profile?.login, ctx.dept],
  );
  const sprintNow = sprintOf.base === base ? sprintOf.sprint : null;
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
  const boardKey = `${base}|${focusKey(focus)}`;

  // A new chat (or another department) starts on the pack's default route, unless ✨ just moved the
  // department on purpose and brought its route along.
  const isEmpty = messages.length === 0;
  useEffect(() => {
    if (!isEmpty) return;
    const kept = carry.current;
    if (kept && kept.dept === ctx.dept) {
      carry.current = null;
      setRouteId(kept.route);
    } else setRouteId(null);
  }, [ctx.dept, isEmpty]);

  // The departure board: asked when the home shows, and again when the repo or the health light changes.
  // It never blocks the home: an empty answer means the pack's quick actions show instead.
  useEffect(() => {
    if (!inApp || !ctx.dept || !isEmpty) return;
    let live = true;
    void loadBoard(ctx.dept, ctx.repo || null, level === "none" ? null : level, stationFocus(focusRef.current)).then((value) => {
      if (!live) return;
      setBoard({ key: boardKey, base, value });
      setSprintOf((was) => (was.base === base && was.sprint === value.sprint ? was : { base, sprint: value.sprint }));
    });
    return () => {
      live = false;
    };
  }, [inApp, ctx.dept, ctx.repo, level, isEmpty, boardKey, base]);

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
  /** Stop: a run is stopped in Rust; a send still being prepared (refine runs first) never starts. */
  const stopJob = () => {
    if (!jobId) return;
    stoppedRef.current.add(jobId);
    void stop(jobId);
  };
  const last = messages.at(-1);
  const {
    ref: scrollRef,
    onScroll,
    away,
    scrollToBottom,
  } = useStickToBottom(
    `${messages.length}.${last?.text.length ?? 0}.${last?.tools.length ?? 0}.${last?.live}`,
  );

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
              error: failed ? t(copy.runError) : undefined,
            };
          });
          break;
        case "error":
          patchLast((m) => ({
            ...settle(m),
            streaming: false,
            error: e.message,
          }));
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
    async (gateId: string, end: Outcome | null, startedAt: number, sid: string | null, source: GateSource | undefined, finalText: string) => {
      let outcome: Outcome = end ?? "fail";
      if (outcome === "ok" && sid && (await brainFallbackState(sid).catch(() => null))) outcome = "fallback";
      void gateFinish(gateId, outcome, Date.now() - startedAt, sid);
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
        gate?: { source: GateSource; mode: "full" | "record" };
      },
    ) => {
      const text = prompt.trim();
      if (!text || busy) return;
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
      setJobId(id);
      const ranInPlan = routes.find((r) => r.id === route)?.mode === "plan";
      setMessages([
        ...base,
        { role: "user", text, tools: [], live: null, ...extra },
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
      let askText = text;
      let askRoute = route ?? null;
      let askDept = sessionDept.current;
      let gateId = "";
      let end: Outcome | null = null;
      let seenSession: string | null = opts?.session !== undefined ? opts.session : session;
      let finalText = "";
      const track = (e: Event) => {
        if (e.kind === "started") seenSession = e.session;
        else if (e.kind === "text") finalText = finalText ? `${finalText}\n\n${e.text}` : e.text;
        else if (e.kind === "done") {
          if (e.session) seenSession = e.session;
          if (e.result && e.ok) finalText = e.result;
          end = e.ok ? "ok" : "fail";
        } else if (e.kind === "error") end = "fail";
        onEvent(e);
      };
      try {
        if (opts?.gate) {
          try {
            const g = await prepare({
              raw: text,
              source: opts.gate.source,
              selectedDept: sessionDept.current ?? ctx.dept,
              repo: ctx.repo || null,
              lang: isAr ? "ar" : "en",
              catalog,
              hidden: hidden ?? [],
              mode: opts.gate.mode,
              route: route ?? null,
              refine: (t, d) => refine(t, ctx.repo || null, d, refineFocus(focusRef.current)),
            });
            askText = g.prompt;
            gateId = g.id;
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
        if (stoppedRef.current.delete(id)) {
          track({ kind: "done", session: null, ok: false, result: "stopped" });
          return;
        }
        // A resumed chat keeps its own sub/block; otherwise the picks (or the block the text names) apply.
        const resumedCtx = sessionCtx.current;
        const askBlock = resumedCtx ? resumedCtx.block : ctx.block || detectBlock(text, ctx.blocks.map((b) => b.name));
        const askSub = resumedCtx ? resumedCtx.sub : ctx.sub;
        const title = opts?.title ?? (opts?.gate ? shortTitle(text, askBlock) : null);
        await ask(askText, { jobId: id, session: opts?.session !== undefined ? opts.session : session, title, taskId: task ?? null, repo: ctx.repo || null, route: askRoute, model, effort, timing, department: askDept, sub: askSub || null, block: askBlock || null }, track);
      } catch (err) {
        end = "fail";
        patchLast((m) => ({ ...m, streaming: false, error: String(err) }));
      } finally {
        patchLast((m) => ({
          ...m,
          streaming: false,
          tools: m.live ? [...m.tools, m.live] : m.tools,
          live: null,
        }));
        setJobId(null);
        if (gateId) void closeGate(gateId, end, startedAt, seenSession, opts?.gate?.source, finalText);
      }
    },
    [messages, busy, session, task, ctx.repo, ctx.dept, ctx.sub, ctx.block, ctx.blocks, routes, onEvent, patchLast, scrollToBottom, catalog, hidden, isAr, closeGate],
  );

  /** Runs the last prompt again, in place of the failed answer. */
  const retry = () => {
    const i = messages.findLastIndex((m) => m.role === "user" && !m.local);
    if (i >= 0) {
      const u = messages[i]!;
      const again = !session && i === 0 && !u.answers?.length && !u.declined && !u.card && !task && !stageChat.current;
      void send(u.text, messages.slice(0, i), messages[i + 1]?.route ?? null, { answers: u.answers, declined: u.declined, card: u.card }, again ? { gate: { source: "typed", mode: "full" } } : undefined);
    }
  };

  const newChat = () => {
    if (busy) return;
    setMessages([]);
    setSession(null);
    setResumed(null);
    stageChat.current = null;
    stationRef.current = null;
    sourceRef.current = null;
    lastFill.current = null;
    sessionDept.current = null;
    sessionCtx.current = null;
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
  })

  /** A "Your turn" row: switch to its department, put the prepared prompt in the box, open the gear. */
  const pickTurn = async (item: TurnItem) => {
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
    if (item.dept !== ctx.dept) await ctx.chooseDept(item.dept);
    setFill({ text: item.prompt, focus: true, n: ++fillN.current });
    setSettingsOpen(true);
  };

  if (inApp === null) return null;
  if (!inApp) return <OpenInMachine lang={lang} />;

  const empty = messages.length === 0;
  // The board of this department and repo stays up while a changed focus asks for the next one: no flicker.
  const boardOptions: HomeOption[] = board?.base === base ? optionsFromBoard(board.value, isAr) : [];
  const quickOptions: HomeOption[] = board?.base === base ? optionsFromQuick(pack?.quick_actions ?? [], ctx.repo, isAr) : [];
  // The prompts this department keeps sending come first (the same rows, the same three); the board fills the rest.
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
  // "For you" leads the quick actions: what only this person can unblock now (machine#28), then the usual rows.
  const turnOptions: HomeOption[] = (turn?.items ?? []).map((it) => ({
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
  }));
  const turnByKey = new Map<string, TurnItem>((turn?.items ?? []).map((it) => [`turn:${it.id}`, it]));
  // Ranked, not concatenated: "for you", then the board in its order (it ranks by the focus), the pool only in the slots left.
  const options: HomeOption[] = mergeHome(turnOptions, poolOptions, boardOptions, quickOptions);
  const chosen =
    routes.find((r) => r.id === routeId) ??
    routes.find((r) => r.id === pack?.default_route) ??
    routes[0] ??
    null;
  /** The route that carries work on: the first that is not plan mode. */
  const working = workingRoute(routes);
  /** Sends on the chosen route. A reply to a plan stays on the plan route: it answers or changes the plan. */
  const sendRouted = (text: string, source: GateSource = "typed") => {
    // A filled work order is for someone else: sending it asks the lead to create the issue, not to do the work.
    const order = stationRef.current?.record === "issue" ? stationRef.current : null;
    // The main gate: a new chat's first message gets the whole pipeline; a reply, a filled formula and a work order are only
    // corrected and recorded; a task's run and a stage chat are not the gate's.
    const fresh = messages.length === 0 && !session && !stationRef.current;
    const gate = task || stageChat.current || order ? undefined : { source, mode: fresh ? ("full" as const) : ("record" as const) };
    // Delegation by name: a first message that starts "ask Codex to…" moves the target (and the picker) to that agent.
    // The gate still runs as ever; rows not loaded yet means no mention, never a wait.
    if (fresh && gate && targetRows) {
      const to = mentionTarget(text, targetRows);
      if (to && to !== readTarget()) writeTarget(to);
    }
    void send(order ? orderMessage(text, order.id) : text, undefined, chosen?.id ?? null, undefined, gate ? { gate } : undefined);
    const query = order ? filedQuery("issue", null, text) : null;
    if (query) setFiling({ query, since: new Date().toISOString().slice(0, 10), n: Date.now() });
    if (order) stationRef.current = null;
  };
  /** Accept: the plan becomes work. Only this switches to the working route. */
  const accept = async (m: Message) => {
    if (!working) return;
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
    if (o.logId) void stationLog(ctx.dept, ctx.repo || null, o.logId, "pick");
    if (o.formula) {
      try {
        const f = await fillWith(ctx.dept, o.formula, o.set);
        writeFilled(f.prompt, f.route ?? o.route, { id: f.id, record: f.record }, f);
      } catch {
        // The station's script is unavailable: the option's own English name is the request.
        writeFilled(o.labelEn, o.route, null);
      }
      return;
    }
    stationRef.current = null;
    setFill({ text: o.prompt ?? "", focus: true, refine: routes.length > 0 && o.refine, n: ++fillN.current });
    if (o.route && routes.some((r) => r.id === o.route)) setRouteId(o.route);
  };
  const dismissOption = (o: HomeOption) => {
    if (o.logId) void stationLog(ctx.dept, ctx.repo || null, o.logId, "dismiss");
  };
  /**
   * The panel's request, started: the filled formula is sent, the panel closes and the transcript shows one compact
   * line with the sentence (the full prompt is behind it). A request never continues a stage chat.
   */
  const startComposed = async () => {
    const c = gear.composedRef.current;
    if (!c?.formula || busy) return;
    try {
      // `new` is reserved for this fill: it keeps a new-film request off the stage formulas.
      const f = await fillWith(ctx.dept, c.formula, c.set);
      stationRef.current = { id: f.id, record: f.record };
      void stationLog(ctx.dept, ctx.repo || null, f.id, "pick");
      setSettingsOpen(false);
      const sentence = (isAr ? c.sentence.ar : c.sentence.en) || f.id;
      const fresh = stageChat.current !== null;
      stageChat.current = null;
      if (fresh) setSession(null);
      await send(f.prompt, fresh ? [] : undefined, f.route ?? c.route, { card: { sentence } }, {
        title: sentence,
        formula: f.id,
        model: familyOf(f.model),
        effort: f.effort,
        ...(fresh ? { session: null } : {}),
      });
    } catch {
      // the station's script is unavailable: nothing is sent
    }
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
    const view = await stageView(film, stage);
    if (!view) return;
    const cur = stageChat.current;
    const same = cur?.film === film && cur.stage === stage;
    if (!same) {
      setSession(storedSession(film, stage));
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
  const acceptChip = (c: Extract<Chip, { kind: "formula" }>) => applyMatch(c.match);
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
  /**
   * Enter: in a new chat, a sentence the switch matches fills the box with the formula (the next Enter sends it);
   * anything else, a filled formula and any reply in a running chat send.
   */
  const submitText = async (text: string, source: GateSource = "typed") => {
    // A first typed reply in a stage chat opens that stage's discussion (the agent has not been told the stage yet).
    const sc = stageChat.current;
    if (sc && !busy && !messages.some((m) => m.role === "assistant" && !m.local)) return void askStage(sc.film, sc.stage, text, sc.fallback);
    if (!busy && messages.length === 0 && !stationRef.current) {
      const m = await matchText(ctx.dept, text, ctx.repo || null, stationFocus(focusRef.current));
      if (usableMatch(m)) {
        const prompt = await applyMatch({ ...m, id: m.id });
        if (prompt !== null) {
          setFill({ text: prompt, focus: true, n: ++fillN.current });
          return;
        }
      }
    }
    sendRouted(text, source);
  };
  /** A held work order's Submit: clear the box, or put the caret in it to ask for the summary line. */
  const afterSubmit = () => setFill({ text: "", focus: false, n: ++fillN.current });
  const askSummary = () => setFill({ text: draft.current, focus: true, n: ++fillN.current });
  /** The question card docks in the composer's slot while the last turn is asking. */
  const openQuestions = last?.role === "assistant" && !!last.asked && !busy && !last.streaming ? last.asked : null;
  /** The route the wizard's reply runs on: the turn that asked (the plan route), so the session carries on. */
  const asking = last?.route ?? chosen?.id ?? null;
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
      sub={ctx.sub}
      onSub={ctx.setSub}
      blocks={ctx.blocks}
      block={ctx.block}
      onBlock={ctx.setBlock}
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
        onStart: () => void startComposed(),
        onDraftComposed: draftComposed,
      }
    : undefined

  /** The chat's first message and the answer to it: a split plan is about the first and sits under the second. */
  const firstUserText = messages.find((x) => x.role === "user" && !x.local)?.text.trim() ?? "";
  const firstAnswerIndex = messages.findIndex((x) => x.role === "assistant" && !x.local);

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
              <div className="w-full">
                <Composer
                  settings={settingsProp}
                  lang={lang}
                  onSend={(text, source) => void submitText(text, source)}
                  onStop={stopJob}
                  busy={busy}
                  initialText={prompt}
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
                  onPickFormula={pickFormula}
                  onAttachVideo={(p) => void attachVideo(p)}
                  plus={gear.plus}
                  onOpenSource={gear.openSource}
                  autoFocus
                />
                {contextLine}
                {task && (
                  <SubmitWork lang={lang} task={task} draft={() => draft.current} onDone={afterSubmit} onAskSummary={askSummary} />
                )}
              </div>
              {!settingsOpen && <RequestCards lang={lang} />}
              {!settingsOpen && (
              <Suggestions
                options={options}
                isAr={isAr}
                onPick={(o) => {
                  const item = turnByKey.get(o.key);
                  void (item ? pickTurn(item) : pickOption(o));
                }}
                onDismiss={dismissOption}
                disabled={busy}
              />
              )}
            </div>
          ) : (
            <ol className="mx-auto w-full max-w-3xl list-none space-y-7 px-6 pb-8 pt-20 lg:px-10 lg:pt-24">
              {messages.map((m, i) => {
                if (m.role === "user" && m.declined) return <DeclinedLine key={i} text={t(copy.wizDeclined)} />;
                if (m.role === "user" && (m.answers?.length || isAnswersMessage(m.text)))
                  return <AnswerBlock key={i} isAr={isAr} lines={m.answers?.length ? m.answers : parseAnswers(m.text)} />;
                if (m.role === "user" && m.card) return <RequestLine key={i} sentence={m.card.sentence} prompt={m.text} isAr={isAr} />;
                if (m.role === "assistant" && m.stage) {
                  const view = m.stage;
                  return (
                    <StageTurn
                      key={`${i}.${m.text}`}
                      view={view}
                      active={i === messages.length - 1 && !busy}
                      isAr={isAr}
                      onAnswer={(items) => void answerStage(i, view, items)}
                      onDiscuss={() => void askStage(view.film, view.stage, null, view.fallback)}
                    />
                  );
                }
                const note = splitNote(m.streaming ? hideBlocks(m.text) : m.text);
                return m.role === "user" ? (
                  <UserTurn key={i} text={m.text} first={startsFolded(i)} isAr={isAr} />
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
                    {m.error && (
                      <p
                        role="alert"
                        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-destructive"
                      >
                        <span dir="auto">{m.error}</span>
                        {i === messages.length - 1 && !busy && (
                          <button
                            type="button"
                            onClick={retry}
                            className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 font-medium text-foreground transition-colors hover:bg-muted/70"
                          >
                            <RotateCcwIcon className="size-3.5" aria-hidden />
                            {t(copy.retry)}
                          </button>
                        )}
                      </p>
                    )}
                    {m.streaming && <ClaudeStatus isAr={isAr} seed={String(i)} onStop={stopJob} />}
                    {m.planBlock && !m.streaming && <PlanCard plan={m.planBlock} isAr={isAr} />}
                    {m.remember && !m.streaming && <RememberCard fact={m.remember} isAr={isAr} department={ctx.dept} />}
                    {m.spec && !m.streaming && (
                      <SpecCard
                        spec={m.spec}
                        isAr={isAr}
                        canLock={i === messages.length - 1 && !busy}
                        error={i === messages.length - 1 ? lockError : null}
                        onLock={() => void lockSpec(i, m)}
                      />
                    )}
                    {!m.streaming && m.text && !m.error && (
                      <TurnActions text={m.text} isAr={isAr} />
                    )}
                    {/* Under the latest answer: carry this chat into a code agent's terminal. A private department offers Claude Code only, and so does a department whose pack has not been read yet. */}
                    {i === messages.length - 1 && !busy && !m.streaming && m.text && !m.error && !m.local && (
                      // its own line: the closed control is an inline button and would sit against Accept
                      <div>
                        <ContinueIn
                          lang={lang}
                          turns={messages.filter((x) => !x.local && x.text.trim()).map((x) => ({ role: x.role, text: x.text }))}
                          privateChat={pack?.data !== "own"}
                          session={session}
                        />
                        {/* A plan becomes GitHub issues: a private chat (customers, money, people) is never offered it. */}
                        {i === messages.length - 1 && splitOk && firstUserText && planWorthy(firstUserText, firstScores) && !splitOpen && (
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
                    {i === firstAnswerIndex && !m.streaming && splitOpen && splitOk && firstUserText && (
                      <SplitPlanCard ask={firstUserText} repo={ctx.repo || null} lang={lang} onCancel={() => setSplitOpen(false)} />
                    )}
                    {i === messages.length - 1 && filing && (
                      <FiledCheck
                        key={filing.n}
                        lang={lang}
                        query={filing.query}
                        since={filing.since}
                        busy={busy}
                        onAskAgain={() => void send(FILE_AGAIN, undefined, working?.id ?? null)}
                      />
                    )}
                    {showAccept({
                      ranInPlan: !!m.plan,
                      last: i === messages.length - 1,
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
          {openQuestions && (
            <div className="pb-1 max-sm:-mx-2">
              <Wizard key={`${messages.length}.${last?.text.length}`} questions={openQuestions} isAr={isAr} onSubmit={answerWizard} onCancel={declineWizard} />
            </div>
          )}
          {/* The composer stays mounted (its draft survives) but out of sight while the card is open. */}
          <div className={openQuestions ? "hidden" : undefined}>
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
            onSend={(text, source) => void submitText(text, source)}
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
            onPickFormula={pickFormula}
            onAttachVideo={(p) => void attachVideo(p)}
            plus={gear.plus}
            onOpenSource={gear.openSource}
            autoFocus
          />
          {contextLine}
          {task && (
            <SubmitWork lang={lang} task={task} draft={() => draft.current} onDone={afterSubmit} onAskSummary={askSummary} />
          )}
          <div className="h-3" aria-hidden />
          </div>
        </div>
      )}
    </div>
  );
}
