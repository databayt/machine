"use client";

// chat — `⏵⏵ bypass permissions on · 4 shells`, right after the two selects as Claude Code has it (the shift+tab hint takes the shells' place when none run): how far the next message may go
// without asking, or that it runs on a free model or as a long run. A tap cycles too.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Locale } from "@/components/local/config";
import { cn } from "@/lib/utils";
import { chatLong, onChatLong } from "./chat-long";
import { chatPay, onChatPay } from "./chat-pay";
import { tr } from "./config";
import { chatMode, modeStart, onChatMode } from "./permission-mode";
import { type Mode, type Stop, STOP_HINT, STOP_LINE, STOP_NOTE, stopOf } from "./permission-pure";
import { extras } from "./run-extras-config";
import { ShellsLink, useShellCount } from "./shells-link";

/** Claude Code's colours: magenta for bypass, violet for edits, teal for a plan, amber for auto. */
const TONE: Record<Stop, string> = {
  bypass: "text-[#af005f] dark:text-[#ff5faf]",
  acceptedits: "text-violet-600 dark:text-violet-400",
  plan: "text-teal-700 dark:text-teal-400",
  auto: "text-amber-700 dark:text-amber-400",
  manual: "text-foreground/80",
  free: "text-foreground/80",
  long: "text-foreground/80",
};
const none = () => null;

export function ModeLine({ isAr, lang, repo, onCycle }: { isAr: boolean; lang: Locale; repo: string | null; onCycle: () => void }) {
  const t = tr(isAr);
  const shells = useShellCount();
  const mode = useSyncExternalStore(onChatMode, chatMode, none);
  const pay = useSyncExternalStore(onChatPay, chatPay, none);
  const long = useSyncExternalStore(onChatLong, () => chatLong().on, () => false);
  const [start, setStart] = useState<Mode | null>(null);
  useEffect(() => {
    let live = true;
    void modeStart().then((s) => live && setStart(s.mode));
    return () => {
      live = false;
    };
  }, []);
  const now = mode ?? start;
  if (!now) return null;
  const stop = stopOf(now, pay === "free", long);
  return (
    <>
    <button type="button" onClick={onCycle} title={`${t(STOP_NOTE[stop])} ${t(STOP_HINT)}`} dir={isAr ? "rtl" : "ltr"} className="inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs transition-colors hover:bg-foreground/5">
      <span aria-hidden className={cn("shrink-0 rtl:-scale-x-100", TONE[stop])}>{stop === "plan" ? "\u23F8\uFE0E" : "\u23F5\u23F5"}</span>
      <span role="status" className={cn("truncate", TONE[stop])}>
        {t(STOP_LINE[stop])}
        {stop === "long" && !repo && <> · {t(extras.needsRepo)}</>}
      </span>
      {shells === 0 && <span className="shrink-0 text-muted-foreground max-sm:hidden">{t(STOP_HINT)}</span>}
    </button>
    <ShellsLink lang={lang} count={shells} />
    </>
  );
}
