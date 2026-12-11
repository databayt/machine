"use client";

// chat — under a turn that ended on a usage limit: when it lifts, "Resume at reset", and "Continue on another lane"
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ClockIcon, SplitIcon } from "lucide-react";

import { type CarryLane, carryOver } from "./limit-carry";
import { limitCopy as c } from "./limit-config";
import { type LimitHit, RESUME_PAD_MS, clockLabel } from "./limit-pure";
import { arm, disarm, useArmed } from "./limit-store";

const PILL = "inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-sm font-medium text-foreground transition-colors hover:bg-muted/70 disabled:opacity-50";
const LANES: { lane: CarryLane; label: typeof c.laneA }[] = [
  { lane: "a", label: c.laneA },
  { lane: "o", label: c.laneO },
  { lane: "f", label: c.laneF },
];

/** Set once an app answers that it has no `chat_carry`: the button is gone for the rest of the run. */
let carryMissing = false;

export function LimitCard({ limit, session, lang, isAr, active }: { limit: LimitHit; session: string | null; lang: string; isAr: boolean; active: boolean }) {
  const router = useRouter();
  const armed = useArmed(session);
  const [lanes, setLanes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(carryMissing);
  const [failed, setFailed] = useState<string | null>(null);
  const t = (k: { en: string; ar: string }) => (isAr ? k.ar : k.en);
  const now = Date.now();
  const when = limit.at !== null ? t(c.resetsAt).replace("{time}", clockLabel(limit.at, now, isAr)) : limit.label ? t(c.resetsWhen).replace("{when}", limit.label) : null;

  const carry = async (lane: CarryLane) => {
    if (!session) return;
    setBusy(true);
    setFailed(null);
    const r = await carryOver(session, lane);
    if (r.ok) return router.push(`/${lang}/?s=${encodeURIComponent(r.session)}`);
    setBusy(false);
    if (r.missing) {
      carryMissing = true;
      setMissing(true);
    } else setFailed(r.why);
  };

  return (
    <div className="flex flex-col gap-2 text-sm text-muted-foreground" dir="auto">
      <p className="flex flex-wrap items-center gap-x-2">
        <ClockIcon className="size-4 shrink-0" aria-hidden />
        <span>
          {t(c.reached)}
          {when ? ` · ${when}` : ""}
        </span>
      </p>
      {active && session && (
        <div className="flex flex-wrap items-center gap-2">
          {armed !== null ? (
            <>
              <span>{t(c.armed).replace("{time}", clockLabel(armed + RESUME_PAD_MS, now, isAr))}</span>
              <button type="button" className={PILL} onClick={() => disarm(session)}>
                {t(c.cancel)}
              </button>
            </>
          ) : (
            limit.at !== null && (
              <button type="button" className={PILL} onClick={() => arm(session, limit.at!)}>
                <ClockIcon className="size-3.5" aria-hidden />
                {t(c.resume)}
              </button>
            )
          )}
          {!missing && !lanes && (
            <button type="button" className={PILL} disabled={busy} onClick={() => setLanes(true)}>
              <SplitIcon className="size-3.5" aria-hidden />
              {busy ? t(c.carrying) : t(c.carry)}
            </button>
          )}
          {!missing && lanes &&
            LANES.map((l) => (
              <button key={l.lane} type="button" className={PILL} disabled={busy} onClick={() => void carry(l.lane)}>
                {t(l.label)}
              </button>
            ))}
        </div>
      )}
      {failed && (
        <p role="alert" className="text-destructive">
          {t(c.carryFailed).replace("{why}", failed)}
        </p>
      )}
    </div>
  );
}
