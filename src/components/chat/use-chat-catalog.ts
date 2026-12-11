"use client";

// chat — the catalog and formulas that feed the "/" menu and the keyword chip
import type { CatalogItem } from "../root/types";
import { type CommandName, commandEntries, completeArgs, hiddenByCommand } from "./command-pure";
import type { FormulaMeta } from "../pack/types";
import { type SlashEntry, matchSkills, packIds } from "./keywords";
import { nativeEntries } from "./native-pure";
import { loadCatalog } from "../menu/data";
import { formulas as loadFormulas } from "../pack/actions";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Bag1 } from "./chat-bag";

export function useChatCatalog(s: Bag1) {
  const { inApp, ctx, isAr, cmdData, pickNow, target } = s;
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
      // Claude Code's own /goal, /compact and /clear: the Claude lane only, sent as typed.
      ...nativeEntries(isAr, target),
      ...formulas,
      ...skills.filter((x) => !hiddenByCommand(x.name, cmdData.snap.toolIds)).sort((a, b) => a.group - b.group || a.name.localeCompare(b.name)),
    ];
  }, [formulaList, catalog, ctx.dept, hidden, isAr, cmdData.snap.toolIds, pickNow, target]);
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
  return {
    catalog, setCatalog, formulaList, setFormulaList, probeN, hidden, skillMatches, slashEntries, commandArgs,
    loadCommandModels, onCommandOpen,
  };
}
