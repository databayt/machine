"use client";

// chat — the gear (settings panel) and the slots it fills with; the draft attached for "Change with Kun"
import type { GearFocus } from "../gear/pure";
import { fillSlots } from "../production/pure";
import { getRefineTarget, setRefineTarget, useRefineTarget } from "../social/refine-target";
import { copy as socialCopy } from "../social/config";
import { stationFocus } from "./focus";
import { departmentNamed } from "./repos";
import { useEffect, useRef } from "react";
import { useGear } from "../gear/content";
import type { Bag8 } from "./chat-bag";

export function useChatGear(s: Bag8) {
  const {
    ctx, t, stageChat, slotsRef, filmRef, sourceRef, lang, busy, refresh, settingsOpen, setSettingsOpen, onFilm, onSettings,
    autoStart, focusRef, boxHas, late,
  } = s;
  // One gear for every department, from `station settings`: Video keeps its film strip as the whole panel.
  // It is a hook, so it sits above the early returns; the stage handler is defined further down.
  const onStageRef = useRef<(name: string) => void>(() => {});
  // The sub-department and block selects lead the gear's first row (moved out of the line under the composer).
  const deptNow = departmentNamed(ctx.profile, ctx.dept);
  // The pack's default sub: the select has no "All of ..." row for it, and it stands in for a sub not yet read.
  const defaultSub = deptNow?.subs.find((x) => x.default)?.name ?? "";
  const gearFocus: GearFocus = {
    deptTitle: { en: deptNow?.title ?? ctx.dept, ar: deptNow?.title_ar || deptNow?.title || ctx.dept },
    subs: (deptNow?.subs ?? []).map((x) => ({ name: x.name, title: { en: x.title, ar: x.title_ar || x.title } })),
    sub: ctx.sub || defaultSub,
    defaultSub: defaultSub || null,
    onSub: ctx.setSub,
    blocks: ctx.blocks.map((b) => b.name),
    block: ctx.block,
    onBlock: ctx.setBlock,
  };
  // The draft attached for "Change with Kun": its chip, and it lets go when the department changes.
  const refineTarget = useRefineTarget();
  const refineChip = refineTarget && refineTarget.dept === ctx.dept ? { label: t(socialCopy.refineChip).replace("{brand}", refineTarget.label), onRemove: () => setRefineTarget(null) } : null;
  useEffect(() => {
    const cur = getRefineTarget();
    if (cur && cur.dept !== ctx.dept) setRefineTarget(null);
  }, [ctx.dept]);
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
  const gear = useGear({
    dept: ctx.dept,
    repo: ctx.repo,
    lang,
    busy,
    refresh,
    open: settingsOpen,
    onOpenChange: setSettingsOpen,
    onStage: (name) => onStageRef.current(name),
    stageOpen: stageChat.current ? { film: stageChat.current.film, stage: stageChat.current.stage } : null,
    onFilm,
    onSettings,
    focus: gearFocus,
    onAutoStart: () => autoStart.current(),
    fillInput: (id, set) => ({ set: slotsFor(id, set), focus: stationFocus(focusRef.current) }),
    holdAutoStart: boxHas,
  })
  late.gear = gear;
  return {
    onStageRef, deptNow, defaultSub, gearFocus, refineTarget, refineChip, slotsFor, gear,
  };
}
