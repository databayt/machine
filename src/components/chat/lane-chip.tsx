"use client";

// chat — one quiet line under the box after a send: what Kun understood and chose for it. The department and the kind of request
// can be changed, from the next message on, and a changed department is remembered for the same words. The formula, the model, the
// agent and a turn that only plans are said, since the mode beside it is only the limit.
import { useEffect, useState } from "react";
import { LayoutGridIcon, RouteIcon } from "lucide-react";
import { intentLanes } from "../gate/actions";
import type { IntentLane } from "../gate/types";
import { formulas } from "../pack/actions";
import type { FormulaMeta, Route } from "../pack/types";
import { loadSettings } from "../settings/actions";
import { MenuSelect } from "./department-select";
import { chosenParts, formulaWords, laneRoute, choiceOf, withOwn } from "./lane-pure";
import { copy, tr } from "./config";
import { STOP_LINE } from "./permission-pure";
import type { RunTrace } from "./trace-pure";
import type { ChatIntent } from "./use-chat-lane";

/** The matched formula's own title in the person's language; its id in words until the list is here, or when it is not in it. */
function useFormulaTitle(id: string | null, isAr: boolean): string | null {
  const [list, setList] = useState<FormulaMeta[]>([]);
  const dept = id?.split(".")[0] ?? "";
  useEffect(() => {
    if (!dept) return;
    let alive = true;
    void formulas(dept).then((all) => alive && setList(all));
    return () => void (alive = false);
  }, [dept]);
  const own = list.find((f) => f.id === id);
  return (own && (isAr ? own.label_ar || own.label_en : own.label_en || own.label_ar)) || formulaWords(id);
}

/** Every kind, for a chat whose first message named none. */
function useKinds(wanted: boolean): IntentLane | null {
  const [lane, setLane] = useState<IntentLane | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void Promise.all([intentLanes(), loadSettings()])
      .then(([all, s]) => live && all.length > 0 && setLane({ id: "", choices: withOwn(all, s?.lane_models) }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [wanted]);
  return wanted ? lane : null;
}

export function LaneChip({ intent, trace, chosen, setRouteId, dept, departments, moveDept, isAr }: { intent: ChatIntent; trace: RunTrace | undefined; chosen: Route | null; setRouteId: (id: string) => void; dept: string | null; departments: readonly { name: string; title: string; title_ar?: string | null }[]; moveDept: (from: string, to: string) => void; isAr: boolean }) {
  const t = tr(isAr);
  const sent = !!trace?.route;
  const read = choiceOf(intent.value) ? intent.value : null;
  const kinds = useKinds(sent && !read);
  const lane = read ?? kinds;
  const { who, plans } = chosenParts(trace);
  const formula = useFormulaTitle(sent ? (trace?.gate?.formula ?? null) : null, isAr);
  if (!lane && !sent) return null;
  const label = t(copy.lane);
  const deptIcon = <LayoutGridIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />;
  const icon = <RouteIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />;
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex flex-wrap items-center gap-x-1.5 px-2 pt-1 text-xs text-muted-foreground">
      {sent && dept && departments.length > 1 && (
        <MenuSelect
          noAll
          isAr={isAr}
          label={t(copy.laneDept)}
          allLabel={t(copy.laneDept)}
          icon={deptIcon}
          allIcon={deptIcon}
          value={dept}
          options={departments.map((d) => ({ key: d.name, label: isAr ? d.title_ar || d.title : d.title, icon: deptIcon }))}
          onChange={(to) => to && to !== dept && moveDept(dept, to)}
        />
      )}
      {formula && <bdi>{formula}</bdi>}
      {lane && (
        <MenuSelect
          noAll
          isAr={isAr}
          label={label}
          allLabel={label}
          icon={icon}
          allIcon={icon}
          value={lane.id}
          options={lane.choices.map((c) => ({ key: c.id, label: isAr ? c.ar : c.en, icon }))}
          onChange={(id) => {
            const next = { ...lane, id: id ?? lane.id };
            intent.set(next);
            const route = laneRoute(choiceOf(next), chosen?.mode);
            if (route) setRouteId(route);
          }}
        />
      )}
      {who.map((w, i) => (
        <span key={w}>
          {(lane || i > 0) && "· "}
          <bdi>{w}</bdi>
        </span>
      ))}
      {plans && <span className="text-teal-700 dark:text-teal-400">· {t(STOP_LINE.plan)}</span>}
    </div>
  );
}
