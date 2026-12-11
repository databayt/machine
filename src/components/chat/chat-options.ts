"use client";

// chat — a tap or a pencil on the home's rows, and a "For you" row
import type { HomeOption } from "./options";
import type { ScoredOption } from "./score";
import type { TurnItem } from "../turn/pure";
import { checkNow, registerMachine } from "../network/actions";
import { copy } from "./config";
import { emitChatResult } from "./result";
import { emptyTrace, traceOptions, traceReduce } from "./trace-pure";
import { openHref } from "./home-ctx";
import { runDo } from "./do-run";
import { recordDismiss, recordPick } from "./home-log";
import { runQuick, stationLog } from "../pack/actions";
import { updateInstall, updateRestart } from "../health/actions";
import type { Bag14 } from "./chat-bag";

export function chatOptions(s: Bag14) {
  const {
    router, lang, startRequest, ctx, setFill, fillN, setSettingsOpen, saveLog, logRef, setHomeLog, writeFilled,
    stationRef, routes, setRouteId, fillWith, running, setRunning, explainRef, t, scored,
  } = s;
  /** A "Your turn" row: switch to its department, put the prepared prompt in the box, open the gear. */
  /** A "For you" row: a tap starts its request in its own department; the pencil (`edit`) puts it in the box. */
  const pickTurn = async (item: TurnItem, edit = false) => {
    if (item.kind === "update") {
      // Staged (macOS/Linux): only the restart is left. Otherwise download, install and restart now.
      // A failure is never swallowed: Settings opens with the message (updateError) and Health shows the saved error.
      await (item.restart ? updateRestart() : updateInstall()).catch((e: unknown) =>
        router.push(`/${lang}/settings/?updateError=${encodeURIComponent(String(e).slice(0, 200))}`),
      );
      return;
    }
    if (item.kind === "do") {
      // A newcomer's setup row runs on a tap only (the pencil does nothing); what happened, or why it did not, lands in the chat as a result.
      if (edit || !item.action) return;
      const out = await runDo(item.action, { lang, isAr: lang === "ar", push: (href) => router.push(href) });
      emitChatResult({ session: null, source: "setup", title: out.ok ? item.title : `${item.title} · ${t(copy.resultFailed)}`, body: out.message });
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

  /** A tap: a formula option fills the box with the station's script (no model) and the person presses Send; a quick action writes its brief and refines. */
  const pickOption = async (o: HomeOption) => {
    if (o.logId) {
      // The slot among the three on screen; absent when the tapped row is not one of the ranked options (the "/" menu, a detail's rows).
      const slot = scored?.findIndex((x) => x.key === o.key) ?? -1;
      void stationLog(ctx.dept, ctx.repo || null, o.logId, "pick", slot >= 0 ? slot : undefined);
      saveLog(recordPick(logRef.current, o.logId, Date.now(), ctx.repo || "", ctx.sub || ""));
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
  return {
    pickTurn, pickOption, editOption, runOption, dismissOption, focusHere,
  };
}
