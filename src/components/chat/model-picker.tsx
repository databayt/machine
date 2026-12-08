"use client";

// chat — the model picker a bare `/model` opens, in the menu's place (under the box). Numbered one-line rows, ↑/↓, a digit, ←/→ for the
// effort, Enter saves, `s` is for this chat only, Esc cancels. Thin on purpose: the rows and the keys are model-picker-pure.ts, and
// saving goes through content.tsx's `/model` code, so the pinned-model and not-applied notes still appear.
import { CheckIcon, ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { cn } from "@/lib/utils";
import { command as C } from "./command-config";
import type { Lane } from "./command-pure";
import { tr } from "./config";
import { cycleEffort, effortLine, effortsOf, highlightIndex, moveIndex, pickerKey, pickerRows, selectionOf, startKey, currentIsExtra, type PickerRow, type Selection } from "./model-picker-pure";
import { MenuShell, keepInView, type MenuPlacement } from "./slash";
import { TargetLogo } from "./target-logo";
import type { Pick, Target } from "./target-pure";

export function ModelPicker({
  isAr,
  lanes,
  current,
  pick,
  privateChat,
  effortOf,
  placement,
  onSave,
  onClose,
  onOpen,
}: {
  isAr: boolean;
  /** The lanes that are ready; the models of the others arrive as they are read. */
  lanes: readonly Lane[];
  current: Target;
  pick: Pick | null;
  privateChat: boolean;
  /** The effort a lane holds now (this chat's, else the saved one). */
  effortOf: (target: Target) => string | null;
  placement: MenuPlacement;
  /** Saves a selection: for new chats, or for this chat only. The picker closes itself. */
  onSave: (sel: Selection, chat: boolean) => void;
  onClose: () => void;
  /** Called once when it opens: the models are read then. */
  onOpen: () => void;
}) {
  const t = tr(isAr);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(() => currentIsExtra({ lanes, current, pick, privateChat }));
  const rows = useMemo(() => pickerRows({ isAr, lanes, current, pick, expanded, privateChat }), [isAr, lanes, current, pick, expanded, privateChat]);
  // The highlight is a row's key, so rows that arrive while models are read never move it to another item.
  const [active, setActive] = useState(() => startKey(rows));
  const [edits, setEdits] = useState<Record<Target, string | null>>({});
  const at = highlightIndex(rows, active);
  const row = rows[at];

  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  useEffect(() => {
    openRef.current();
    list.current?.focus({ preventScroll: true });
  }, []);
  // A press outside the picker cancels (a press in the box too: the box then has the keyboard).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) closeRef.current();
    };
    document.addEventListener("pointerdown", down, true);
    return () => document.removeEventListener("pointerdown", down, true);
  }, []);
  useEffect(() => {
    keepInView(list.current, document.getElementById(`${id}-${at}`), at === 0);
  }, [at, id, rows.length]);

  const act = (r: PickerRow | undefined, chat: boolean) => {
    if (!r) return;
    if (r.kind === "more") {
      if (!chat) setExpanded((v) => !v);
      return;
    }
    const sel = selectionOf(r, { lanes }, edits, effortOf);
    if (!sel) return;
    onSave(sel, chat);
    onClose();
  };
  const effortNow = (r: PickerRow | undefined): string | null => (r ? (r.target in edits ? (edits[r.target] ?? null) : effortOf(r.target)) : null);

  const efforts = row ? effortsOf(row, lanes) : [];
  const line = effortLine(efforts, effortNow(row), isAr);
  const labelWidth = Math.min(22, Math.max(10, ...rows.map((r) => r.label.length + 1)));
  const reading = lanes.some((l) => l.group === "agent" && l.target !== "agent:claude" && l.models === null);

  return (
    <MenuShell ref={root} placement={placement} isAr={isAr} tall className="flex flex-col overflow-hidden px-1.5 pb-2 pt-3">
      <p id={`${id}-title`} className="px-3 text-sm font-medium">
        {t(C.pickerLabel)}
      </p>
      <p className="px-3 pb-1.5 text-xs text-muted-foreground">{t(C.pickerHint)}</p>
      <div
        ref={list}
        id={id}
        role="listbox"
        tabIndex={0}
        aria-labelledby={`${id}-title`}
        aria-activedescendant={row ? `${id}-${at}` : undefined}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          const a = pickerKey(e, isAr);
          if (!a) return;
          e.preventDefault();
          e.stopPropagation();
          if (a.type === "move") setActive(rows[moveIndex(at, rows.length, a.delta)]?.key ?? active);
          else if (a.type === "digit") act(rows.find((r) => r.number === a.n), false);
          else if (a.type === "effort") {
            if (row && efforts.length) setEdits((m) => ({ ...m, [row.target]: cycleEffort(efforts, effortNow(row), a.delta) }));
          } else if (a.type === "enter") act(row, false);
          else if (a.type === "chat") act(row, true);
          else onClose();
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none"
      >
        {rows.map((r, i) => (
          <div
            key={r.key}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === at}
            aria-checked={r.kind === "more" ? undefined : r.current}
            onClick={() => act(r, false)}
            onMouseMove={() => r.key !== active && setActive(r.key)}
            className={cn("flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-1.5 text-start text-[14px] leading-5", i === at && "bg-muted")}
          >
            <span className="flex w-4 shrink-0 justify-center tabular-nums text-muted-foreground" aria-hidden>
              {r.kind === "more" ? expanded ? <ChevronDownIcon className="size-4 rtl:-scale-x-100" /> : <ChevronRightIcon className="size-4 rtl:-scale-x-100" /> : r.number && r.number <= 9 ? r.number : ""}
            </span>
            <TargetLogo src={r.logo} />
            <span className="flex shrink-0 items-center gap-1.5 truncate" style={{ width: `${labelWidth}ch` }}>
              <bdi className="truncate" dir="auto">
                {r.label}
              </bdi>
              {r.current && <CheckIcon className="size-3.5 shrink-0" aria-label="✓" />}
            </span>
            {r.desc && (
              <span className="min-w-0 flex-1 truncate text-muted-foreground" dir="auto" title={r.desc}>
                {r.desc}
              </span>
            )}
          </div>
        ))}
        {reading && <p className="px-3 py-1.5 text-xs text-muted-foreground">{t(C.pickerReading)}</p>}
      </div>
      <p className="flex items-center gap-2 px-3 pt-2 text-xs text-muted-foreground" aria-live="polite">
        <span aria-hidden>◐</span>
        <span>{line.text}</span>
        {line.adjust && <span className="opacity-70">{line.adjust}</span>}
      </p>
      <p className="px-3 pt-1 text-xs text-muted-foreground/80">{t(C.pickerKeys)}</p>
    </MenuShell>
  );
}
