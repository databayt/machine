"use client";

// chat — "Build with Claude Code": a seat's last answer is the prompt, the whole conversation rides with it (the Brainstorm page's carry).
import { MAX_CONTEXT_CHARS, carryHref, seedTargets, transcriptText } from "../brainstorm/handoff";
import { seatThread } from "../brainstorm/actions";
import { terminalLanes, terminalSaveContext } from "../terminal/actions";
import { buildContext, lastAnswer, peekThread, seatLabel } from "./seat-thread-pure";
import { seatCopy } from "./seat-config";
import { readTarget } from "./target-pure";
import { useRouter } from "next/navigation";
import { useState } from "react";

export type CarryResult = "ok" | "no-thread" | "no-claude" | "failed";

/** Saves the seat conversation as the Claude Code lane's context and opens that lane on it. The chat's own state is left as it is. */
export async function carryToClaude(router: { push: (href: string) => void }, lang: string, priv: boolean): Promise<CarryResult> {
  const thread = peekThread();
  const target = readTarget();
  if (!thread || !target.startsWith("seat:")) return "no-thread";
  try {
    const lanes = await terminalLanes();
    const claude = seedTargets(lanes, priv).find((l) => l.lane === "c");
    if (!claude) return "no-claude";
    const saved = await seatThread(thread);
    const name = seatLabel(target.slice(5));
    if (!saved || !lastAnswer(saved.turns)) return "no-thread";
    const text = buildContext(saved.turns, name, transcriptText(saved.turns, name, MAX_CONTEXT_CHARS));
    const path = await terminalSaveContext(name, text);
    router.push(carryHref(lang, claude.lane, path));
    return "ok";
  } catch {
    return "failed";
  }
}

export const carryLine = (r: CarryResult, isAr: boolean): string => {
  const k = r === "no-claude" ? seatCopy.noClaude : r === "no-thread" ? seatCopy.noThread : seatCopy.failed;
  return isAr ? k.ar : k.en;
};

/** The button under a seat answer that ends with a prompt; a refusal shows as one muted line beside it. */
export function BuildWithClaude({ lang, isAr, priv }: { lang: string; isAr: boolean; priv: boolean }) {
  const router = useRouter();
  const [why, setWhy] = useState<CarryResult | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void carryToClaude(router, lang, priv).then((r) => {
            setBusy(false);
            setWhy(r === "ok" ? null : r);
          });
        }}
        className="inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1 font-medium text-background transition-colors hover:bg-foreground/85 disabled:opacity-50"
      >
        {isAr ? seatCopy.build.ar : seatCopy.build.en}
      </button>
      {why && (
        <span dir="auto" className="text-muted-foreground">
          {carryLine(why, isAr)}
        </span>
      )}
    </div>
  );
}
