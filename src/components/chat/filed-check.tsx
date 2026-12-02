"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Locale } from "@/components/local/config";
import { findIssueByText } from "../tasks/actions";
import type { Found } from "../tasks/types";
import { copy } from "./config";

/**
 * After a plan is accepted the agent is told to file an issue. This looks on GitHub once that turn is over and
 * says plainly whether it is there: a link, or "not filed yet" with Check again and Ask again. Nothing shows
 * while the turn runs, or when `gh` cannot be asked.
 */
export function FiledCheck({
  lang,
  query,
  since,
  busy,
  onAskAgain,
}: {
  lang: Locale;
  /** What to search for (the film id, the plan's title). */
  query: string;
  /** YYYY-MM-DD: only issues created on or after it count. */
  since: string;
  /** The run is still going. */
  busy: boolean;
  /** Tell the agent again to file it. */
  onAskAgain: () => void;
}) {
  const isAr = lang === "ar";
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en);
  const [state, setState] = useState<"waiting" | "checking" | "found" | "missing" | "unknown">("waiting");
  const [hit, setHit] = useState<Found | null>(null);
  const sawBusy = useRef(false);

  const check = useCallback(async () => {
    setState("checking");
    try {
      const found = await findIssueByText(query, since);
      setHit(found[0] ?? null);
      setState(found.length > 0 ? "found" : "missing");
    } catch {
      setState("unknown"); // gh missing or signed out: say nothing rather than a false alarm
    }
  }, [query, since]);

  // The check starts when the accepted turn has run and ended, not before.
  useEffect(() => {
    if (busy) sawBusy.current = true;
    else if (sawBusy.current) {
      sawBusy.current = false;
      void check();
    }
  }, [busy, check]);

  if (state === "waiting" || state === "unknown") return null;
  return (
    <p role={state === "missing" ? "alert" : "status"} dir="auto" className="flex flex-wrap items-center gap-x-3 py-2 text-sm text-muted-foreground">
      {state === "checking" && <span>{t(copy.filedChecking)}</span>}
      {state === "found" && hit && (
        <a href={hit.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          {t(copy.filedFound)}: {hit.title}
        </a>
      )}
      {state === "missing" && (
        <>
          <span className="text-destructive">{t(copy.filedMissing)}</span>
          <button type="button" className="underline underline-offset-2" onClick={() => void check()}>
            {t(copy.filedCheckAgain)}
          </button>
          <button type="button" disabled={busy} className="underline underline-offset-2 disabled:opacity-50" onClick={onAskAgain}>
            {t(copy.filedAskAgain)}
          </button>
        </>
      )}
    </p>
  );
}
