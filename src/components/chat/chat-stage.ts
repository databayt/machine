"use client";

// chat — one stage of a film in the chat
import type { Answered } from "./ask-pure";
import type { Message } from "./message";
import { type StageView, parseStage, splitAnswers, stageFromStatus, stageSessionKey } from "./stage-pure";
import { copy } from "./config";
import { familyOf } from "./model-pure";
import { filmData, lockStage } from "../production/actions";
import { specFile } from "./block-pure";
import { stageFormula } from "../production/pure";
import { formulas, stationLog, stationStage } from "../pack/actions";
import { SPEC_FORMULA, listedId } from "../pack/formula-id";
import type { Bag16 } from "./chat-bag";

export function chatStage(s: Bag16) {
  const {
    routes, ctx, busy, starter, stageChat, setSession, chatRepo, setResumed, stationRef, lastFill, setRouteId,
    setLockError, setMessages, scrollToBottom, fillWith, t, send, session, rev, setRefresh, filmRef,
  } = s;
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
  /** The discussion: the video agent on the read-only route, formula `video.production.spec` (an older kun: the stage's own formula). */
  const askStage = async (film: string, stage: string, typed: string | null, fallback = false) => {
    if (busy) return;
    try {
      // The id goes to kun as kun's own formula list gave it (either layout), never rebuilt here.
      const list = await formulas(ctx.dept);
      const id = fallback ? stageFormula(stage, list) : (listedId(list, SPEC_FORMULA) ?? SPEC_FORMULA);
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
  return {
    planRoute, storedSession, stageView, openStage, askStage, refreshStage, answerStage, lockSpec,
  };
}
