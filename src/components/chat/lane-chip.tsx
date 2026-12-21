"use client";

// chat — one quiet line under the box after a send: what Kun chose for it. The kind of request can be changed, from the next
// message on; the model, the agent and a turn that only plans are said, since the mode beside it is only the limit.
import { useEffect, useState } from "react";
import { RouteIcon } from "lucide-react";
import { intentLanes } from "../gate/actions";
import type { IntentLane } from "../gate/types";
import type { Route } from "../pack/types";
import { loadSettings } from "../settings/actions";
import { MenuSelect } from "./department-select";
import { chosenParts, laneRoute, choiceOf, withOwn } from "./lane-pure";
import { copy, tr } from "./config";
import { STOP_LINE } from "./permission-pure";
import type { RunTrace } from "./trace-pure";
import type { ChatIntent } from "./use-chat-lane";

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

export function LaneChip({ intent, trace, chosen, setRouteId, isAr }: { intent: ChatIntent; trace: RunTrace | undefined; chosen: Route | null; setRouteId: (id: string) => void; isAr: boolean }) {
  const t = tr(isAr);
  const sent = !!trace?.route;
  const read = choiceOf(intent.value) ? intent.value : null;
  const kinds = useKinds(sent && !read);
  const lane = read ?? kinds;
  const { who, plans } = chosenParts(trace);
  if (!lane && !sent) return null;
  const label = t(copy.lane);
  const icon = <RouteIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />;
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex flex-wrap items-center gap-x-1.5 px-2 pt-1 text-xs text-muted-foreground">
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
