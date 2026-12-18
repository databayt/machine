"use client";

// chat — under the box: how full this chat's memory is, and how much of the plan's 5-hour and weekly windows is used. Read from the file the kun statusline writes;
// nothing shows when there is no fresh file (see ../limits).
import { useEffect, useState } from "react";

import { cn } from "@/lib/utils";
import { readLimits } from "../limits/actions";
import { limitCopy as c } from "./limit-config";
import { type BarRow, type LimitsFile, type Shade, barOf, clockLabel, shadeOf } from "./limit-pure";

const FILL: Record<Shade, string> = { ok: "bg-foreground/35", warn: "bg-amber-500", hot: "bg-red-500" };
const POLL_MS = 60_000;

function Meter({ label, row, isAr }: { label: string; row: BarRow; isAr: boolean }) {
  const reset = row.resetsAt !== null ? c.barResets[isAr ? "ar" : "en"].replace("{time}", clockLabel(row.resetsAt * 1000, Date.now(), isAr)) : null;
  return (
    <span className="inline-flex items-center gap-1.5" title={reset ? `${label} ${row.pct}% · ${reset}` : `${label} ${row.pct}%`}>
      <span>{label}</span>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={row.pct}
        className="relative h-1.5 w-14 overflow-hidden rounded-full bg-muted"
      >
        <span className={cn("absolute inset-y-0 start-0 rounded-full", FILL[row.shade])} style={{ width: `${row.pct}%` }} />
      </span>
      <span dir="ltr" className={cn("tabular-nums", row.shade === "hot" && "text-red-500", row.shade === "warn" && "text-amber-600")}>
        {row.pct}%
      </span>
      {reset && <span className="max-sm:hidden">· {reset}</span>}
    </span>
  );
}

export function UsageBar({ isAr, context }: { isAr: boolean; context?: number | null }) {
  const [file, setFile] = useState<LimitsFile | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const read = () =>
      void readLimits().then((f) => {
        if (live) {
          setFile(f);
          setTick((n) => n + 1);
        }
      });
    read();
    const timer = setInterval(read, POLL_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  void tick;
  const bar = barOf(file, Math.floor(Date.now() / 1000));
  const full = context ?? null;
  if (!bar && full === null) return null;
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en);
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pt-2 text-xs text-muted-foreground" dir="auto">
      {full !== null && <Meter label={t(c.barContext)} row={{ pct: full, shade: shadeOf(full), resetsAt: null }} isAr={isAr} />}
      {bar?.five && <Meter label={t(c.barFive)} row={bar.five} isAr={isAr} />}
      {bar?.week && <Meter label={t(c.barWeek)} row={bar.week} isAr={isAr} />}
    </div>
  );
}
