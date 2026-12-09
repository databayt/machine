"use client";

// chat — the context vector: one key for what the home reads, the spelling kit and the scored options
import type { HomeOption } from "./options";
import { type ScoredOption, explain, rank } from "./score";
import type { SpellKit } from "./live-pure";
import type { TurnItem } from "../turn/pure";
import { buildKnown, detectSources, sprintWords, targetCtx } from "./home-ctx";
import { bumpShown, logItems } from "./home-log";
import { ctxKey, makeCtx } from "./context-vector";
import { useEffect, useMemo } from "react";
import type { Bag9 } from "./chat-bag";

export function useChatVector(s: Bag9) {
  const {
    ctx, focus, target, formulaModel, formulaEffort, gear, level, isAr, typed, awareIn, sprintNow, catalog, hidden,
    vocab, detectRef, rejected, turn, boardAll, fKey, poolList, homeLog, explainRef, isEmpty, bumpedFor, saveLog,
    logRef,
  } = s;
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
  return {
    rawCtx, cKey, chatCtx, termInputs, detect, known, spellKit, turnOptions, turnByKey, scored,
  };
}
