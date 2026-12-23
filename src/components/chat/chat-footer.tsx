"use client";

// chat — under a running chat: the questions card, scroll-down and the composer
import { useState } from "react";
import { ArrowDownIcon } from "lucide-react";
import { BlockedCard } from "./blocked-card";
import type { Message } from "./message";
import { Composer } from "./composer";
import { LaneChip } from "./lane-chip";
import { gatePacks, recordMove } from "../gate/actions";
import { departmentsFor } from "./repos";
import { splitReferences } from "./attach";
import { SubmitWork, Wizard } from "./chat-cards";
import { UsageBar } from "./usage-bar";
import { copy } from "./config";
import type { Bag } from "./chat-bag";

export function ChatFooter({
  startView, isAr, t, starter, openQuestions, messages, lastTurn, answerWizard, declineWizard, away, scrollToBottom,
  composerBase, suggested, keepEnd, longAsk, contextLine, task, privChat, citesChat, lang, draft, afterSubmit, askSummary, intent, chosen, setRouteId,
  retry, sendOn, busy, atDoor, doorStart, ctx, pinned, setPinned, sessionDept,
}: Pick<
  Bag,
  | "atDoor" | "doorStart" | "retry" | "sendOn" | "busy" | "ctx" | "pinned" | "setPinned" | "sessionDept"
  | "startView" | "isAr" | "t" | "starter" | "openQuestions" | "messages" | "lastTurn" | "answerWizard"
  | "declineWizard" | "away" | "scrollToBottom" | "composerBase" | "suggested" | "keepEnd" | "longAsk" | "contextLine" | "task"
  | "privChat" | "citesChat" | "lang" | "draft" | "afterSubmit" | "askSummary" | "intent" | "chosen" | "setRouteId"
>) {
  const [closed, setClosed] = useState<Message | null>(null);
  const blocked = !busy && lastTurn?.blocked && !lastTurn.streaming && closed?.blocked !== lastTurn.blocked ? lastTurn.blocked : null;
  const asked = blocked ? messages.findLast((m) => m.role === "user" && !m.local) : undefined;
  const run = messages.findLast((m) => m.trace?.route)?.trace;
  // The person says where the message belongs: the chat goes on there from the next message, and the same words go there next time.
  const moveDept = (from: string, to: string) => {
    sessionDept.current = to;
    void gatePacks().then((all) => {
      const pack = all.find((p) => p.department === to);
      if (sessionDept.current === to) setPinned({ dept: to, routes: pack?.routes ?? [], defaultRoute: pack?.default_route ?? null });
    });
    // The chat's first message is the one Kun placed. A formula's run is sent filled, so its card holds the words that were typed.
    const first = messages.find((m) => m.role === "user" && !m.local);
    const words = first?.card?.sentence ?? first?.text ?? "";
    if (first && !first.private && !citesChat) void recordMove(splitReferences(words)?.body ?? words, from, to);
  };
  const heldText = asked && !asked.private && !privChat ? asked.text : null;
  return (
    <div data-chat-column className="relative mx-auto w-full max-w-3xl px-6 pb-[max(env(safe-area-inset-bottom),20px)] lg:px-10 lg:pb-8">
      {startView.phase === "asking" && startView.pending && (
        <div className="pb-1 max-sm:-mx-2">
          <Wizard
            key={`start.${startView.pending.sentence}.${startView.pending.shown.length}`}
            questions={startView.pending.asks}
            initial={startView.pending.initial}
            isAr={isAr}
            submitLabel={t(copy.startRun)}
            onSubmit={(items) => void starter.answer(items)}
            onCancel={() => starter.pause()}
            onSkip={() => void starter.skip()}
            onBack={startView.pending.req.from === "gear" ? () => starter.back() : undefined}
          />
        </div>
      )}
      {openQuestions && (
        <div className="pb-1 max-sm:-mx-2">
          <Wizard key={`${messages.length}.${lastTurn?.text.length}`} questions={openQuestions} isAr={isAr} onSubmit={answerWizard} onCancel={declineWizard} onSkip={atDoor ? doorStart : undefined} skipLabel={t(copy.doorStart)} />
        </div>
      )}
      {blocked && (
        <div className="pb-1 max-sm:-mx-2">
          <BlockedCard key={messages.length} blocked={blocked} text={heldText} lang={lang} isAr={isAr} retry={retry} sendOn={sendOn} onClose={() => setClosed(lastTurn!)} />
        </div>
      )}
      {/* The composer stays mounted (its draft survives) but out of sight while the card is open. */}
      <div className={openQuestions || blocked || startView.phase === "asking" ? "hidden" : undefined}>
      {away && (
        <button
          type="button"
          onClick={() => scrollToBottom()}
          aria-label={t(copy.scrollDown)}
          className="absolute -top-14 start-1/2 flex size-10 -translate-x-1/2 items-center justify-center rounded-full border border-border/60 bg-background shadow-[0_2px_10px_rgba(0,0,0,0.12)] rtl:translate-x-1/2"
        >
          <ArrowDownIcon className="size-5" aria-hidden />
        </button>
      )}
      <Composer
        {...composerBase}
        next={suggested.next}
        onNextUsed={suggested.used}
        onMenuFlow={keepEnd}
        menuPlacement="flow"
      />
      <LaneChip intent={intent} trace={run} chosen={chosen} setRouteId={setRouteId} dept={pinned?.dept ?? ctx.dept} departments={departmentsFor(ctx.profile, ctx.repo)} moveDept={moveDept} isAr={isAr} />
      {longAsk}
      {contextLine}
      <UsageBar isAr={isAr} context={messages.findLast((m) => m.trace?.usage)?.trace?.usage?.context} />
      {task && !citesChat && (
        <SubmitWork lang={lang} task={task} draft={() => draft.current} onDone={afterSubmit} onAskSummary={askSummary} />
      )}
      <div className="h-3" aria-hidden />
      </div>
    </div>
  );
}
