"use client";

// chat — the action rows under a setup reply: the person taps one, it runs, and what happened is said right under it
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CheckIcon, Loader2Icon } from "lucide-react";
import type { DoAction } from "./types";
import { doKey, doLabel } from "./do-pure";
import { runDo } from "./do-run";

export function DoRows({ actions, lang, isAr }: { actions: DoAction[] | undefined; lang: string; isAr: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Record<string, { ok: boolean; message: string }>>({});
  if (!actions?.length) return null;
  const tap = async (a: DoAction) => {
    const key = doKey(a);
    if (busy) return;
    setBusy(key);
    const out = await runDo(a, { lang, isAr, push: (href) => router.push(href) });
    setSaid((s) => ({ ...s, [key]: out }));
    setBusy(null);
  };
  return (
    <ul className="flex flex-col gap-2" aria-label={isAr ? "إجراءات مقترحة" : "Suggested actions"}>
      {actions.map((a) => {
        const key = doKey(a);
        const out = said[key];
        return (
          <li key={key} className="flex flex-col gap-1">
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void tap(a)}
              className="inline-flex w-fit items-center gap-2 rounded-full bg-muted px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 disabled:opacity-60"
            >
              {busy === key ? <Loader2Icon className="size-4 animate-spin" aria-hidden /> : out?.ok ? <CheckIcon className="size-4" aria-hidden /> : null}
              {doLabel(a, isAr)}
            </button>
            {out && (
              <p dir="auto" role={out.ok ? "status" : "alert"} className={out.ok ? "text-sm text-muted-foreground" : "text-sm text-destructive"}>
                {out.message}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
