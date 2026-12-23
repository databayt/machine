"use client";

// chat — filling the box: the station's script, the chip, the match, the attached video
import { type Chip, chipFacts, routeChip } from "./keywords";
import type { Match } from "../pack/types";
import { copy } from "./config";
import { fill as fillFormula, formulas, stationLog } from "../pack/actions";
import { listedId } from "../pack/formula-id";
import { parseRefined } from "./refine";
import { readRequest } from "./read-request";
import { refine } from "./actions";
import { refineFocus, stationFocus } from "./focus";
import { routePreview } from "../route/actions";
import { splitReferences } from "./attach";
import { usableMatch } from "./options";
import type { Bag13 } from "./chat-bag";

export function chatFill(s: Bag13) {
  const {
    stationRef, setFormulaModel, setFormulaEffort, setFill, fillN, setRouteId, tapRef, slotsFor, ctx, focusRef,
    lastFill, gear, setSettingsOpen, carry, routes, probeN, formulaList, isAr, t, hidden, skillMatches, draft,
    startRequest, sourceRef, setReadList, flags,
  } = s;
  const matched = (dept: string, text: string) => readRequest(flags.current.oneRequest, { dept, text, source: "typed", repo: ctx.repo || null, focus: stationFocus(focusRef.current) });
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

  /** One fill through the station, with the selected film and the attached video handed over as slots; remembers it. */
  const fillWith = async (dept: string, wanted: string, set: Record<string, string> = {}) => {
    tapRef.current = Date.now();
    // An id the app wrote itself (a row's Quote, a fallback request) goes to kun as kun's own list gives it, old layout or new.
    const id = listedId(await formulas(dept), wanted) ?? wanted;
    const slots = slotsFor(id, set);
    const f = await fillFormula(dept, id, ctx.repo || null, slots, stationFocus(focusRef.current));
    lastFill.current = { id: f.id, set: slots, prompt: f.prompt };
    return f;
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
    const m = await matched(ctx.dept, text);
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
    const dept = ctx.dept;
    const [m, route] = await Promise.all([
      matched(dept, text),
      routePreview(text, ctx.dept, ctx.repo || null).catch(() => null),
    ]);
    if (n !== probeN.current) return null;
    // The reader's list goes to the home's ranker, never into the box; a match sent to another department says nothing about this one.
    setReadList({ dept, items: m.dept ? [] : (m.read ?? []) });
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
  return {
    writeFilled, fillWith, draftComposed, applyMatch, refineText, probe, acceptChip, dismissChip, pickFormula,
    attachVideo,
  };
}
