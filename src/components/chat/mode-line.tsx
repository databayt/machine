"use client";

// chat — `⏵⏵ bypass permissions on`, right after the two selects and in their size: how far the next message may go without asking, or that it runs on a
// free model or as a long run. Hidden until shift+tab, which shows it for a moment; a tap on it cycles too. The running shells stay beside it.
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Locale } from "@/components/local/config";
import { cn } from "@/lib/utils";
import { chatLong, onChatLong } from "./chat-long";
import { chatPay, onChatPay } from "./chat-pay";
import { tr } from "./config";
import { chatMode, modePresses, modeStart, onChatMode, onModePress } from "./permission-mode";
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
const zero = () => 0;
/** Long enough to read the longest line. */
const SHOW_MS = 2500;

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
  // Hidden at rest: each press shows it for a moment, like a toast, and starts the moment again.
  const presses = useSyncExternalStore(onModePress, modePresses, zero);
  const [shown, setShown] = useState(false);
  const [seen, setSeen] = useState(presses);
  if (presses !== seen) {
    setSeen(presses);
    setShown(true);
  }
  useEffect(() => {
    if (!shown) return;
    const id = setTimeout(() => setShown(false), SHOW_MS);
    return () => clearTimeout(id);
  }, [shown, presses]);
  const now = mode ?? start;
  if (!now) return null;
  const stop = stopOf(now, pay === "free", long);
  // A long run with no repo cannot start: that is something to do, so it stays until a repo is picked.
  const blocked = stop === "long" && !repo;
  const on = shown || blocked;
  return (
    <>
    {/* Always in the page, so a screen reader hears the words arrive. */}
    <span role="status" className="contents">
      {on && (
        <button type="button" onClick={onCycle} title={`${t(STOP_NOTE[stop])} ${t(STOP_HINT)}`} dir={isAr ? "rtl" : "ltr"} className="inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-sm transition-[opacity,background-color] duration-200 hover:bg-foreground/5 starting:opacity-0">
          <span aria-hidden className={cn("shrink-0 rtl:-scale-x-100", TONE[stop])}>{stop === "plan" ? "\u23F8\uFE0E" : "\u23F5\u23F5"}</span>
          <span className={cn("truncate", TONE[stop])}>
            {t(STOP_LINE[stop])}
            {blocked && <> · {t(extras.needsRepo)}</>}
          </span>
        </button>
      )}
    </span>
    <ShellsLink lang={lang} count={shells} dot={on} />
    </>
  );
}
