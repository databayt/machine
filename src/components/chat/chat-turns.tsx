"use client";

// chat — the transcript: one row per turn
import { AgentMessage } from "./agent-message";
import { AgentTurn, AnswerBlock, DeclinedLine, RequestLine, UserTurn } from "./turn";
import { Fragment } from "react";
import { Prose } from "./prose";
import { StageTurn } from "./chat-cards";
import { TraceFold } from "./trace";
import { copy } from "./config";
import { isAnswersMessage, parseAnswers } from "./ask-pure";
import { mentionCopy } from "./mention-config";
import { startsFolded } from "./clamp-pure";
import type { Bag } from "./chat-bag";

export function ChatTurns({
  jobId, messages, t, isAr, startView, cardAt, starter, lastIdx, busy, answerStage, askStage, retry, editLast, sendToKun, stopJob,
  privChat, citesChat, ctx, lockError, lockSpec, lang, pack, session, task, splitOk, firstUserText, firstScores, splitOpen,
  setSplitOpen, firstAnswerIndex, draft, frontSkip, setMessages, setFill, fillN, filing, send, working, accept,
}: Pick<
  Bag,
  | "jobId" | "messages" | "t" | "isAr" | "startView" | "cardAt" | "starter" | "lastIdx" | "busy" | "answerStage"
  | "askStage" | "retry" | "editLast" | "sendToKun" | "stopJob" | "privChat" | "citesChat" | "ctx" | "lockError" | "lockSpec" | "lang"
  | "pack" | "session" | "task" | "splitOk" | "firstUserText" | "firstScores" | "splitOpen" | "setSplitOpen"
  | "firstAnswerIndex" | "draft" | "frontSkip" | "setMessages" | "setFill" | "fillN" | "filing" | "send"
  | "working" | "accept"
>) {
  return (
    <ol className="mx-auto w-full max-w-3xl list-none space-y-7 px-6 pb-8 pt-20 lg:px-10 lg:pt-24">
      {messages.map((m, i) => {
        if (m.role === "user" && m.declined) return <DeclinedLine key={i} text={t(copy.wizDeclined)} />;
        if (m.role === "user" && (m.answers?.length || isAnswersMessage(m.text)))
          return <AnswerBlock key={i} isAr={isAr} lines={m.answers?.length ? m.answers : parseAnswers(m.text)} />;
        if (m.role === "user" && m.card) {
          const line = <RequestLine key={i} sentence={m.card.sentence} prompt={m.text} isAr={isAr} />;
          // Esc closed the questions: the card stays, with Continue. Nothing has started.
          if (startView.phase !== "paused" || i !== cardAt.current) return line;
          return (
            <Fragment key={i}>
              {line}
              <li className="flex items-center justify-end gap-3 text-sm text-muted-foreground">
                <span>{t(copy.startPaused)}</span>
                <button type="button" onClick={() => starter.resume()} className="rounded-full bg-foreground px-3 py-1 font-medium text-background hover:bg-foreground/85">
                  {t(copy.startContinue)}
                </button>
              </li>
            </Fragment>
          );
        }
        if (m.role === "assistant" && m.stage) {
          const view = m.stage;
          return (
            <StageTurn
              key={`${i}.${m.text}`}
              view={view}
              active={i === lastIdx && !busy}
              isAr={isAr}
              onAnswer={(items) => void answerStage(i, view, items)}
              onDiscuss={() => void askStage(view.film, view.stage, null, view.fallback)}
            />
          );
        }
        if (m.role === "assistant" && m.result) {
          return (
            <AgentTurn key={i}>
              <p dir="auto" className="text-sm text-muted-foreground">
                {t(copy.resultFrom).replace("{source}", m.result.source)}
                {m.result.title ? ` · ${m.result.title}` : ""}
              </p>
              {m.text && <Prose text={m.text} />}
              <TraceFold trace={m.trace} isAr={isAr} />
            </AgentTurn>
          );
        }
        if (m.role === "user")
          return (
          <Fragment key={i}>
            <UserTurn text={m.text} first={startsFolded(i)} isAr={isAr} />
            {m.seatPath && (
              <li className="px-1 text-xs text-muted-foreground" dir="auto">
                {t(mentionCopy.seatPaths)}
              </li>
            )}
          </Fragment>
          );
        return (
          <AgentMessage
            key={i}
            m={m}
            i={i}
            jobId={jobId}
            isAr={isAr}
            lastIdx={lastIdx}
            busy={busy}
            retry={retry}
            editLast={editLast}
            t={t}
            sendToKun={sendToKun}
            stopJob={stopJob}
            privChat={privChat}
            citesChat={citesChat}
            ctx={ctx}
            lockError={lockError}
            lockSpec={lockSpec}
            lang={lang}
            messages={messages}
            pack={pack}
            session={session}
            task={task}
            splitOk={splitOk}
            firstUserText={firstUserText}
            firstScores={firstScores}
            splitOpen={splitOpen}
            setSplitOpen={setSplitOpen}
            firstAnswerIndex={firstAnswerIndex}
            draft={draft}
            frontSkip={frontSkip}
            setMessages={setMessages}
            setFill={setFill}
            fillN={fillN}
            filing={filing}
            send={send}
            working={working}
            accept={accept}
          />
        );
      })}
    </ol>
  );
}
