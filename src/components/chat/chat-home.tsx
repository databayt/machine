"use client";

// chat — the empty chat: the greeting, the composer and the suggestions
import { Composer } from "./composer";
import { RequestCards, SubmitWork } from "./chat-cards";
import { Suggestions } from "./suggestions";
import { addressAction } from "./start-pure";
import { copy, greeting } from "./config";
import type { Bag } from "./chat-bag";

export function ChatHome({
  isAr, resumed, t, warmer, composerBase, prompt, hint, onPickOption, onSkipSlot, setIntentView, intentControl,
  runExtras, longAsk, contextLine, task, privChat, lang, draft, afterSubmit, askSummary, settingsOpen, intentList, options, more, turnByKey,
  pickTurn, pickOption, dismissOption, editOption, busy, running, intentView,
}: Pick<
  Bag,
  | "isAr" | "resumed" | "t" | "warmer" | "composerBase" | "prompt" | "hint" | "onPickOption" | "onSkipSlot"
  | "setIntentView" | "intentControl" | "runExtras" | "longAsk" | "contextLine" | "task" | "privChat" | "lang" | "draft" | "afterSubmit"
  | "askSummary" | "settingsOpen" | "intentList" | "options" | "more" | "turnByKey" | "pickTurn" | "pickOption"
  | "dismissOption" | "editOption" | "busy" | "running" | "intentView"
>) {
  return (
    <div data-chat-column className="mx-auto flex min-h-full w-full max-w-3xl flex-col items-center justify-center gap-8 px-6 pb-[12vh] pt-20 lg:px-10 lg:pt-24">
      <div className="text-center">
        <h1
          className={`text-balance font-display font-bold leading-snug ${isAr ? "text-3xl sm:text-4xl" : "text-xl tracking-tight sm:text-2xl"}`}
        >
          {greeting(isAr)}
        </h1>
        {resumed && (
          <p className="mt-2 text-sm text-muted-foreground">
            {t(copy.continuing)}: {resumed}
          </p>
        )}
      </div>
      <div className="w-full" onFocusCapture={() => warmer.current?.()} onKeyDownCapture={() => warmer.current?.()}>
        <Composer
          {...composerBase}
          initialText={addressAction(prompt)?.text}
          hint={hint}
          onPickOption={onPickOption}
          onSkipSlot={onSkipSlot}
          onIntent={setIntentView}
          intentControl={intentControl}
          menuPlacement="over"
        />
        {contextLine}
        {runExtras}
        {longAsk}
        {task && !privChat && (
          <SubmitWork lang={lang} task={task} draft={() => draft.current} onDone={afterSubmit} onAskSummary={askSummary} />
        )}
      </div>
      {!settingsOpen && <RequestCards lang={lang} />}
      {!settingsOpen && (
      <Suggestions
        options={intentList ?? options}
        more={intentList ? undefined : more ?? undefined}
        isAr={isAr}
        onPick={(o) => {
          // The options of the detail the box asks: the box writes them in (and keeps the caret).
          if (o.transient) return void intentControl.current?.pick(intentList?.findIndex((r) => r.key === o.key) ?? -1);
          const item = turnByKey.get(o.key);
          void (item ? pickTurn(item) : pickOption(o));
        }}
        onDismiss={(o) => (o.transient ? intentControl.current?.skip() : dismissOption(o))}
        onEdit={(o) => {
          const item = turnByKey.get(o.key);
          void (item ? pickTurn(item, true) : editOption(o));
        }}
        disabled={busy || running}
        highlighted={intentList ? intentView!.highlighted : null}
        listId={intentList ? intentView!.listId : undefined}
      />
      )}
    </div>
  );
}
