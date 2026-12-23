"use client";

// chat — ` · 4 shells` after the permission line: the terminals still running in this app, as Claude Code counts them. A tap opens them.
import Link from "next/link";
import type { Locale } from "@/components/local/config";
import { useInMachine } from "../shell/content";
import { runningShells, shellsText } from "../terminal/pure";
import { useSessions } from "../terminal/use-sessions";

/** How many terminals still run, live. Zero outside the app. */
export function useShellCount(): number {
  return runningShells(useSessions(useInMachine() === true)?.sessions ?? []);
}

export function ShellsLink({ lang, count, dot }: { lang: Locale; count: number; /** Something stands before it on the line. */ dot: boolean }) {
  if (count === 0) return null;
  return (
    <>
      {dot && <span aria-hidden className="text-sm text-muted-foreground">·</span>}
      <Link href={`/${lang}/terminal/`} dir={lang === "ar" ? "rtl" : "ltr"} className="shrink-0 rounded-lg px-2 py-1 text-sm text-[#005faf] transition-colors hover:bg-foreground/5 dark:text-[#5fafff]">
        {shellsText(count, lang === "ar")}
      </Link>
    </>
  );
}
