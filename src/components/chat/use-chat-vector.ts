"use client";

// chat — the context vector: one key for what the home reads, the spelling kit and the scored options
import { departmentsFor } from "./repos";
import { type HomeOption, MAX_OPTIONS } from "./options";
import { type ScoredOption, explain, rank } from "./score";
import type { SpellKit } from "./live-pure";
import type { TurnItem } from "../turn/pure";
import { buildKnown, detectSources, sprintWords, targetCtx } from "./home-ctx";
import { SHOWN_DEBOUNCE_MS, bumpShown, impressionKey, logItems, migrateIds, readFor, shouldLogShown } from "./home-log";
import { stationShown } from "../pack/actions";
import type { ReadItem } from "../pack/types";
import { ctxKey, makeCtx } from "./context-vector";
import { useEffect, useMemo, useRef } from "react";
import type { Bag9 } from "./chat-bag";

const NO_READ: ReadItem[] = [];
const NO_IDS: string[] = [];

export function useChatVector(s: Bag9) {
  const {
    ctx, focus, target, formulaModel, formulaEffort, gear, level, isAr, typed, awareIn, sprintNow, catalog, hidden,
    vocab, detectRef, rejected, turn, boardAll, fKey, poolList, homeLog, explainRef, isEmpty, bumpedFor, saveLog,
    logRef, readList, setReadList, boxHas, setHomeLog,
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
      depts: departmentsFor(ctx.profile, ctx.repo),
      people: [ctx.profile?.login ?? "", ...(ctx.profile?.name ?? "").split(/\s+/)].filter((x) => x.length > 2),
      vocab,
      // Dictation knows the titles of the sprint's tasks, except a private one's.
      sprintTitles: sprintWords(sprintNow?.tasks),
    }),
    [catalog, hidden, ctx.repos, ctx.repo, ctx.blocks, ctx.profile, vocab, sprintNow],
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
  // The sentence reader's list counts for this department and a box with words in it; emptying the box or leaving the department drops it.
  const readNow = readFor(readList, ctx.dept, boxHas, NO_READ);
  useEffect(() => {
    if ((!boxHas || readList.dept !== ctx.dept) && readList.items.length) setReadList({ dept: ctx.dept, items: [] });
  }, [boxHas, ctx.dept, readList, setReadList]);
  // The top ten (the home shows three, "More" shows the rest); the three keep the diversity rules.
  const ranked = useMemo<ScoredOption[] | null>(() => {
    const all = boardAll?.key === fKey ? boardAll.value : null;
    if (!all) return null;
    return rank(all.candidates, chatCtx, all.weights, {
      read: readNow,
      pool: poolList,
      turn: turnOptions,
      log: logItems(homeLog, ctx.repo, ctx.sub),
      nowMs: Date.now(),
      sprint: sprintNow ? { end: sprintNow.end, login: ctx.profile?.login ?? "", tasks: sprintNow.tasks } : null,
    }, 10);
  }, [boardAll, fKey, chatCtx, readNow, poolList, turnOptions, homeLog, sprintNow, ctx.profile?.login, ctx.repo, ctx.sub]);
  const scored = useMemo<ScoredOption[] | null>(() => (ranked ? ranked.slice(0, MAX_OPTIONS) : null), [ranked]);
  // A renamed quick action keeps its history: the board names its old ids (`was`); the log moves them to the new id, once.
  useEffect(() => {
    const all = boardAll?.key === fKey ? boardAll.value : null;
    if (!all) return;
    const was: Record<string, string> = {};
    for (const c of all.candidates) for (const old of c.was ?? []) if (old && old !== c.id) was[old] = c.id;
    if (Object.keys(was).length === 0) return;
    const next = migrateIds(logRef.current, was);
    if (next === logRef.current) return;
    saveLog(next);
    setHomeLog(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the log or the board changing is when a migration can apply
  }, [boardAll, fKey, homeLog]);
  // Why these three: the trace of the next first message keeps it. The shown counts grow once per board, never per re-rank.
  useEffect(() => {
    explainRef.current = scored ? explain(scored) : [];
    if (!scored || !isEmpty || bumpedFor.current === boardAll) return;
    bumpedFor.current = boardAll;
    if (scored.length) saveLog(bumpShown(logRef.current, scored.map((o) => o.id)));
  }, [scored, isEmpty, boardAll, saveLog]);
  // The impression: which three were on screen, in which slot, once they have held still (the home's reshuffles while a person types are not logged).
  // Ids only. The last one logged is kept per department, so going back to a department with the same three adds nothing.
  const shownLast = useRef(new Map<string, string>());
  const shownIds = isEmpty && scored ? scored.map((o) => o.logId ?? "") : NO_IDS;
  const shownKey = impressionKey(shownIds);
  useEffect(() => {
    if (!shouldLogShown(shownIds, shownLast.current.get(ctx.dept))) return;
    const dept = ctx.dept;
    const timer = setTimeout(() => {
      shownLast.current.set(dept, shownKey);
      void stationShown(dept, ctx.repo || null, shownIds);
    }, SHOWN_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key says when the ordered ids changed
  }, [shownKey, ctx.dept, ctx.repo]);
  return {
    rawCtx, cKey, chatCtx, termInputs, detect, known, spellKit, turnOptions, turnByKey, scored, ranked,
  };
}
