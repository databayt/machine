"use client";

// chat — the intent lane of this chat, under the box: shown, and changed from a list. A change applies from the next message.
import { RouteIcon } from "lucide-react";
import type { Route } from "../pack/types";
import { MenuSelect } from "./department-select";
import { choiceOf, laneRoute } from "./lane-pure";
import { copy, tr } from "./config";
import type { ChatIntent } from "./use-chat-lane";

export function LaneChip({ intent, chosen, setRouteId, isAr }: { intent: ChatIntent; chosen: Route | null; setRouteId: (id: string) => void; isAr: boolean }) {
  const lane = intent.value;
  if (!lane || !choiceOf(lane)) return null;
  const label = tr(isAr)(copy.lane);
  const icon = <RouteIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />;
  return (
    <div dir={isAr ? "rtl" : "ltr"} className="flex px-2 pt-1 text-xs text-muted-foreground">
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
    </div>
  );
}
