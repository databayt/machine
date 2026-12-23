"use client";

// chat — one agent turn: its tools, text, error with Retry, cards, trace, Accept
import { ClaudeStatus, ContinueIn, EndingCard, FiledCheck, PlanCard, RememberCard, SpecCard, SplitPlanCard } from "./chat-cards";
import { AgentTurn, TurnActions } from "./turn";
import { TurnBody } from "./turn-body";
import { planAccepted, roughTokens } from "./parts-pure";
import { FILE_AGAIN, showAccept } from "./accept";
import { RotateCcwIcon } from "lucide-react";
import type { Message } from "./message";
import { BuildWithClaude } from "./seat-handoff";
import { DoRows } from "./do-rows";
import { LimitCard } from "./limit-card";
import { PermitInTurn } from "../permit/card";
import { Pictures } from "./pictures";
import { TraceFold } from "./trace";
import { copy } from "./config";
import { copy as gabrielCopy } from "../gabriel/config";
import { planWorthy } from "../gabriel/pure";
import type { Bag } from "./chat-bag";
import { isSpecFormula } from "../pack/formula-id";

export function AgentMessage({
  jobId, isAr, lastIdx, busy, retry, editLast, t, sendToKun, stopJob, privChat, citesChat, ctx, lockError, lockSpec, lang, messages, pack,
  session, task, splitOk, firstUserText, firstScores, splitOpen, setSplitOpen, firstAnswerIndex, draft, frontSkip,
  setMessages, setFill, fillN, filing, send, working, accept, m, i,
}: Pick<
  Bag,
  | "jobId" | "isAr" | "lastIdx" | "busy" | "retry" | "editLast" | "t" | "sendToKun" | "stopJob" | "privChat" | "citesChat" | "ctx" | "lockError"
  | "lockSpec" | "lang" | "messages" | "pack" | "session" | "task" | "splitOk" | "firstUserText" | "firstScores"
  | "splitOpen" | "setSplitOpen" | "firstAnswerIndex" | "draft" | "frontSkip" | "setMessages" | "setFill" | "fillN"
  | "filing" | "send" | "working" | "accept"
> & { m: Message; i: number }) {
  // Regenerate and Edit sit under the latest real answer only: not while a run is going, not under a local line (a private refusal).
  const latest = i === lastIdx && !busy && !m.local;
  return (
    <AgentTurn>
      <TurnBody m={m} isAr={isAr} />
      {m.streaming && <PermitInTurn job={jobId} isAr={isAr} />}
      {!m.streaming && <DoRows actions={m.doActions} lang={lang} isAr={isAr} />}
      {m.files?.length ? <Pictures files={m.files} isAr={isAr} /> : null}
      {m.error && (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-destructive"
        >
          <span dir="auto">{m.error}</span>
          {i === lastIdx && !busy && (
            <button
              type="button"
              onClick={retry}
              className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 font-medium text-foreground transition-colors hover:bg-muted/70"
            >
              <RotateCcwIcon className="size-3.5" aria-hidden />
              {t(copy.retry)}
            </button>
          )}
          {i === lastIdx && !busy && !m.blocked && m.failKind && m.failKind !== "private" && (
            <button
              type="button"
              onClick={sendToKun}
              className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 font-medium text-foreground transition-colors hover:bg-muted/70"
            >
              {t(copy.useKun)}
            </button>
          )}
        </p>
      )}
      {m.limit && !m.streaming && <LimitCard limit={m.limit} session={session} lang={lang} isAr={isAr} active={i === lastIdx && !busy} />}
      {m.streaming && <ClaudeStatus isAr={isAr} seed={String(i)} tokens={roughTokens(m.parts)} onStop={stopJob} />}
      {m.planBlock && !m.streaming && <PlanCard plan={m.planBlock} isAr={isAr} />}
      {m.job && !m.streaming && !m.local && !m.blocked && (
        <EndingCard job={m.job} isAr={isAr} onNext={i === lastIdx && !busy ? (text) => setFill({ text, focus: true, n: ++fillN.current }) : undefined} />
      )}
      {m.remember && !citesChat && !m.streaming && <RememberCard fact={m.remember} isAr={isAr} department={ctx.dept} />}
      {m.spec && !m.streaming && (
        <SpecCard
          spec={m.spec}
          isAr={isAr}
          canLock={i === lastIdx && !busy}
          error={i === lastIdx ? lockError : null}
          onLock={() => void lockSpec(i, m)}
        />
      )}
      {!m.streaming && m.text && !m.error && (
        <TurnActions
          text={m.text}
          isAr={isAr}
          onRegenerate={latest ? retry : undefined}
          onEdit={latest && messages[i - 1]?.role === "user" && !messages[i - 1]!.answers?.length && !messages[i - 1]!.declined && !messages[i - 1]!.card ? editLast : undefined}
        />
      )}
      {!m.streaming && <TraceFold trace={m.trace} isAr={isAr} />}
      {/* Under the latest answer: carry this chat into a code agent's terminal. A private department offers Claude Code only, and so does a department whose pack has not been read yet. */}
      {i === lastIdx && !busy && !m.streaming && m.text && !m.error && !m.local && (
        // its own line: the closed control is an inline button and would sit against Accept
        <div>
          <ContinueIn
            lang={lang}
            turns={messages.filter((x) => !x.local && x.text.trim()).map((x) => ({ role: x.role, text: x.text }))}
            privateChat={pack?.data !== "own" || privChat}
            session={session}
            task={task}
          />
          {/* A plan becomes GitHub issues: a private chat (customers, money, people) is never offered it. */}
          {i === lastIdx && splitOk && !citesChat && firstUserText && planWorthy(firstUserText, firstScores) && !splitOpen && (
            <button
              type="button"
              className="ms-4 shrink-0 whitespace-nowrap text-sm text-muted-foreground transition-colors hover:text-foreground"
              onClick={() => setSplitOpen(true)}
            >
              {isAr ? gabrielCopy.split.ar : gabrielCopy.split.en}
            </button>
          )}
        </div>
      )}
      {m.build && i === lastIdx && !busy && !m.streaming && !m.error && <BuildWithClaude lang={lang} isAr={isAr} priv={privChat} />}
      {i === firstAnswerIndex && !m.streaming && splitOpen && splitOk && !citesChat && firstUserText && (
        <SplitPlanCard ask={firstUserText} repo={ctx.repo || null} lang={lang} onCancel={() => setSplitOpen(false)} />
      )}
      {m.front === "split" && !citesChat && !m.streaming && messages[i - 1]?.text && (
        <SplitPlanCard
          ask={m.door?.ask ?? messages[i - 1]!.text}
          facts={m.door?.facts}
          repo={ctx.repo || null}
          lang={lang}
          onCancel={() => {
            // Nothing ran: both turns (or the whole talk at the door) go and the words return to the box (above anything typed since). Sent again as they are, they run as a normal chat.
            const words = (m.door?.ask ?? messages[i - 1]!.text).trim();
            const typedSince = draft.current.trim();
            frontSkip.current = words;
            setMessages((all) => all.filter((x, n) => (m.door ? !!x.command || !!x.result : n !== i && n !== i - 1)));
            setFill({ text: typedSince && typedSince !== words ? `${words}\n\n${typedSince}` : words, focus: true, n: ++fillN.current });
          }}
        />
      )}
      {i === lastIdx && filing && (
        <FiledCheck
          key={filing.n}
          lang={lang}
          query={filing.query}
          since={filing.since}
          busy={busy}
          onAskAgain={() => !privChat && void send(FILE_AGAIN, undefined, working?.id ?? null)}
        />
      )}
      {showAccept({
        ranInPlan: !!m.plan && !planAccepted(m.parts),
        last: i === lastIdx,
        busy,
        streaming: !!m.streaming,
        hasText: !!m.text,
        asking: !!m.asked,
        failed: !!m.error,
        hasWorkingRoute: !!working,
        lockInstead: !!m.spec || isSpecFormula(m.formula),
      }) && (
        <button
          type="button"
          onClick={() => void accept(m)}
          className="inline-flex items-center rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition-colors hover:bg-foreground/85"
        >
          {t(copy.acceptPlan)}
        </button>
      )}
    </AgentTurn>
  );
}
