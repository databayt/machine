"use client";

import { useState } from "react";

import type { Locale } from "@/components/local/config";
import { useLive } from "@/lib/use-live";
import { pickLocalFiles } from "../media/actions";
import { useInMachine } from "../shell/content";
import { receiptsDiscard, receiptsPending, receiptsRetry, receiptsWatch, submitWork } from "./actions";
import { copy } from "./config";
import { progressLine, splitSummary } from "./submit";
import type { PendingView } from "./types";

/**
 * The one button of a held work order: Submit («سلّم العمل»). It reads the box as the summary (and a
 * `next:` line as the line for the next person), opens the file picker, uploads the files with a progress
 * line, and posts the receipt. With nothing in the box it asks for one line instead. A refusal shows
 * kun's own reason in place of the progress line.
 */
export function SubmitWork({
  lang,
  task,
  draft,
  onDone,
  onAskSummary,
}: {
  lang: Locale;
  /** The held task, `databayt/<repo>#<n>`. */
  task: string;
  /** The composer's current text. */
  draft: () => string;
  /** The files are in and the receipt posted: clear the box. */
  onDone: () => void;
  /** Nothing in the box: focus it. */
  onAskSummary: () => void;
}) {
  const isAr = lang === "ar";
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  // Receipts saved but not yet in kun's hands: shown until the heartbeat (or Retry) delivers them. Rust reads the outbox
  // every half minute while this window holds the lease and sends `receipts://live` when it changed.
  const inApp = useInMachine();
  const { value: pending, setValue: setPending, reload: refresh } = useLive<PendingView[]>({
    event: "receipts://live",
    load: receiptsPending,
    watch: receiptsWatch,
    renewMs: 30_000,
    enabled: inApp === true,
  });
  const mine = (pending ?? []).filter((p) => p.task === task);

  async function submit() {
    const { summary, next } = splitSummary(draft());
    if (!summary) {
      setFailed(false);
      setLine(t(copy.submitAsk));
      onAskSummary();
      return;
    }
    const paths = await pickLocalFiles(t(copy.submitPick), "any").catch(() => []);
    if (paths.length === 0) return;
    setBusy(true);
    setFailed(false);
    setLine(null);
    try {
      await submitWork(task, paths, summary, next, (e) => setLine(progressLine(e, isAr)));
      const left = await receiptsPending();
      setPending(left);
      // The files are up; if the receipt could not be posted it waits in the outbox and the note below says so.
      setLine(left.some((p) => p.task === task) ? null : t(copy.submitDone));
      onDone();
    } catch (e) {
      setFailed(true);
      setLine(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <button
        type="button"
        disabled={busy}
        onClick={() => void submit()}
        className="inline-flex shrink-0 items-center rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition-colors hover:bg-foreground/85 disabled:opacity-50"
      >
        {t(copy.submit)}
      </button>
      {mine.length > 0 && (
        <p role="status" dir="auto" className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
          <span>
            {mine[0].refused ? `${t(copy.receiptRefused)}: ${mine[0].refused}` : t(copy.receiptPending)}
          </span>
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => void receiptsRetry().then(setPending).catch(refresh)}
          >
            {t(copy.receiptRetry)}
          </button>
          {mine[0].refused && (
            <button
              type="button"
              className="underline underline-offset-2"
              onClick={() => void receiptsDiscard(mine[0].receiptId).then(setPending)}
            >
              {t(copy.receiptDiscard)}
            </button>
          )}
        </p>
      )}
      {line && (
        <p
          role={failed ? "alert" : "status"}
          dir="auto"
          className={`min-w-0 text-sm ${failed ? "text-destructive" : "text-muted-foreground"}`}
        >
          {line}
        </p>
      )}
    </div>
  );
}
