"use client";

// chat — the machine's home: one component that calls the chat's parts in the order they ran as a single body (see chat-bag.ts).
import { useHeld } from "./blocked-held";
import { ChatFooter } from "./chat-footer";
import { ChatHome } from "./chat-home";
import { ChatLoading } from "./loading";
import { ChatTurns } from "./chat-turns";
import { Rehearsal } from "./rehearsal";
import { OpenInMachine } from "../shell/content";
import { ConverseHost } from "../voice/converse-host";
import { grow } from "./chat-bag";
import { type ChatProps, useChatState } from "./use-chat-state";
import { useChatSync } from "./use-chat-sync";
import { useChatCatalog } from "./use-chat-catalog";
import { useChatFocus } from "./use-chat-focus";
import { useChatHome } from "./use-chat-home";
import { useChatPrompts } from "./use-chat-prompts";
import { useChatResume } from "./use-chat-resume";
import { useChatRun } from "./use-chat-run";
import { useChatSend } from "./use-chat-send";
import { useChatNew } from "./use-chat-new";
import { useChatGear } from "./use-chat-gear";
import { useChatVector } from "./use-chat-vector";
import { useChatPlace } from "./use-chat-place";
import { useChatResults } from "./use-chat-results";
import { usePlanJoin } from "./use-plan-join";
import { homeOptions } from "./home-options";
import { localTurns } from "./chat-local";
import { chatFill } from "./chat-fill";
import { chatOptions } from "./chat-options";
import { chatRoute } from "./chat-route";
import { chatStage } from "./chat-stage";
import { chatBus } from "./chat-bus";
import { chatCommand } from "./chat-command";
import { chatDoor } from "./chat-door";
import { chatSubmit } from "./chat-submit";
import { chatStart } from "./chat-start";
import { chatPanels } from "./chat-panels";

/**
 * The machine's home — the chat in mkan's /find shell, with no bar: the greeting mid-screen with
 * starter cards above a pill composer pinned to the bottom, user bubbles, plain agent text, folded tool
 * steps and an orange working line. The mega menu (layout) holds chats, lanes and settings.
 */
export default function ChatContent(props: ChatProps) {
  const s1 = useChatState(props);
  useChatSync(s1);
  const s2 = grow(s1, useChatCatalog(s1));
  const s3 = grow(s2, useChatFocus(s2));
  const s4 = grow(s3, useChatHome(s3));
  const s5 = grow(s4, useChatPrompts(s4));
  useChatResume(s5);
  const s6 = grow(s5, useChatRun(s5));
  const s7 = grow(s6, useChatSend(s6));
  const s8 = grow(s7, useChatNew(s7));
  const s9 = grow(s8, useChatGear(s8));
  const s10 = grow(s9, useChatVector(s9));
  const s11 = grow(s10, useChatResults(s10));
  useHeld(s11);
  usePlanJoin(s11);
  useChatPlace(s11);

  if (s11.inApp === null) return <ChatLoading />;
  if (!s11.inApp) return <OpenInMachine lang={s11.lang} />;

  const s12 = grow(s11, homeOptions(s11));
  const s13 = grow(s12, localTurns(s12));
  const s14 = grow(s13, chatFill(s13));
  const s15 = grow(s14, chatOptions(s14));
  const s16 = grow(s15, chatRoute(s15));
  const s17 = grow(s16, chatStage(s16));
  const s18 = grow(s17, chatBus(s17));
  const s19 = grow(s18, chatCommand(s18));
  const s19d = grow(s19, chatDoor(s19));
  const s20 = grow(s19d, chatSubmit(s19d));
  const s21 = grow(s20, chatStart(s20));
  const s22 = grow(s21, chatPanels(s21));
  const s = s22;

  return (
    <div className="flex h-full flex-col overflow-x-clip">
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={s.scrollRef}
          onScroll={s.onScroll}
          className="relative flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
        >
          {s.empty ? (
            <ChatHome
              isAr={s.isAr}
              resumed={s.resumed}
              t={s.t}
              warmer={s.warmer}
              composerBase={s.composerBase}
              prompt={s.prompt}
              hint={s.hint}
              onPickOption={s.onPickOption}
              onSkipSlot={s.onSkipSlot}
              setIntentView={s.setIntentView}
              intentControl={s.intentControl}
              longAsk={s.longAsk}
              contextLine={s.contextLine}
              task={s.task}
              citesChat={s.citesChat}
              lang={s.lang}
              draft={s.draft}
              afterSubmit={s.afterSubmit}
              askSummary={s.askSummary}
              settingsOpen={s.settingsOpen}
              intentList={s.intentList}
              options={s.options}
              more={s.more}
              turnByKey={s.turnByKey}
              pickTurn={s.pickTurn}
              pickOption={s.pickOption}
              dismissOption={s.dismissOption}
              editOption={s.editOption}
              busy={s.busy}
              running={s.running}
              intentView={s.intentView}
            />
          ) : (
            <ChatTurns
              jobId={s.jobId}
              messages={s.messages}
              t={s.t}
              isAr={s.isAr}
              startView={s.startView}
              cardAt={s.cardAt}
              starter={s.starter}
              lastIdx={s.lastIdx}
              busy={s.busy}
              answerStage={s.answerStage}
              askStage={s.askStage}
              retry={s.retry}
              editLast={s.editLast}
              sendToKun={s.sendToKun}
              stopJob={s.stopJob}
              privChat={s.privChat}
              citesChat={s.citesChat}
              ctx={s.ctx}
              lockError={s.lockError}
              lockSpec={s.lockSpec}
              lang={s.lang}
              pack={s.pack}
              session={s.session}
              task={s.task}
              splitOk={s.splitOk}
              firstUserText={s.firstUserText}
              firstScores={s.firstScores}
              splitOpen={s.splitOpen}
              setSplitOpen={s.setSplitOpen}
              firstAnswerIndex={s.firstAnswerIndex}
              draft={s.draft}
              frontSkip={s.frontSkip}
              setMessages={s.setMessages}
              setFill={s.setFill}
              fillN={s.fillN}
              filing={s.filing}
              send={s.send}
              working={s.working}
              accept={s.accept}
            />
          )}
        </div>
      </div>

      {!s.empty && (
        <ChatFooter
          startView={s.startView}
          ctx={s.ctx}
          pinned={s.pinned}
          setPinned={s.setPinned}
          sessionDept={s.sessionDept}
          isAr={s.isAr}
          t={s.t}
          starter={s.starter}
          openQuestions={s.openQuestions}
          retry={s.retry}
          sendOn={s.sendOn}
          atDoor={s.atDoor}
          doorStart={s.doorStart}
          busy={s.busy}
          messages={s.messages}
          lastTurn={s.lastTurn}
          answerWizard={s.answerWizard}
          declineWizard={s.declineWizard}
          away={s.away}
          scrollToBottom={s.scrollToBottom}
          composerBase={s.composerBase}
          suggested={s.suggested}
          keepEnd={s.keepEnd}
          longAsk={s.longAsk}
          contextLine={s.contextLine}
          task={s.task}
          privChat={s.privChat}
          citesChat={s.citesChat}
          lang={s.lang}
          draft={s.draft}
          afterSubmit={s.afterSubmit}
          askSummary={s.askSummary}
          intent={s.intent}
          chosen={s.chosen}
          setRouteId={s.setRouteId}
        />
      )}
      <Rehearsal messages={s.messages} busy={s.busy} dept={s.ctx.dept} ready={!!s.gateKit} newChat={s.newChat} submit={(text, source) => void s.submitText(text, source)} stop={() => void s.stopJob()} />
      <ConverseHost lang={s.lang} context={s.composerBase.voice} onHandoff={(text) => s.composerBase.onSend(text, "voice", [], true)} onLines={s.voiceLines} />
    </div>
  );
}
