import { cn } from "@/lib/utils";
import { hasArabic } from "../intent/pure";
import { VoiceBar } from "../voice/voice-bar";
import { slashOptionId } from "./slash";
import { copy } from "./config";
import { highlight } from "./composer-highlight";
import type { GhostText } from "./use-composer-fields";
import type { T } from "./composer-env";

/** The text area with the layers drawn under it: underlined words, dictation (draft and voice bar) and the grey completion. */
export function ComposerField({ t, text, spans, flashing, voiceDraft, busy, ghostShown, nextShown, textareaRef, onChange, onKeyDown, onSelect, autoFocus, slashOpen, optionsOpen, listId, slashAt, optionsId, optionAtShown }: {
  t: T;
  text: string;
  spans: [number, number][];
  flashing: [number, number] | null;
  voiceDraft: string | null;
  busy: boolean;
  ghostShown: GhostText | null;
  nextShown: string | null;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onSelect: (at: number) => void;
  autoFocus?: boolean;
  slashOpen: boolean;
  optionsOpen: boolean;
  listId: string;
  slashAt: number;
  optionsId: string;
  optionAtShown: number | null;
}) {
  /** Dictating: the box is drawn by the layer below, with the words and the voice bar at the caret. */
  const talking = voiceDraft !== null && !busy;
  // The selection, not the caret state: the composer puts the caret back before the recording starts.
  const caretAt = talking ? (textareaRef.current?.selectionStart ?? text.length) : 0;
  const head = text.slice(0, caretAt);
  const tail = text.slice(caretAt);
  return (
    <div className="relative min-w-0 flex-1 self-center">
      {!talking && (spans.length > 0 || flashing) && (
        <div
          aria-hidden
          dir="auto"
          className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words px-1 py-2 text-[17px] leading-6 text-transparent"
        >
          {highlight(text, spans, flashing)}
        </div>
      )}
      {talking && (
        // In flow: it gives the box the height of the text with the draft (up to six lines).
        <div aria-hidden dir="auto" className="max-h-[168px] overflow-hidden whitespace-pre-wrap break-words px-1 py-2 text-[17px] leading-6">
          {head}
          {voiceDraft && head && !/\s$/.test(head) ? " " : ""}
          <span className="text-muted-foreground/60">{voiceDraft}</span>
          <VoiceBar />
          {tail}
        </div>
      )}
      {ghostShown && (
        <div
          aria-hidden
          dir="auto"
          className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words px-1 py-2 text-[17px] leading-6 text-transparent"
        >
          {text}
          {ghostShown.hint ? (
            // The hint's language follows the typed text, not the screen: isolated, so it reads in its own direction.
            <span className="text-muted-foreground/60">
              {ghostShown.text.match(/^\s*/)?.[0]}
              <bdi dir={hasArabic(ghostShown.text) ? "rtl" : "ltr"}>{ghostShown.text.trimStart()}</bdi>
            </span>
          ) : (
            <span className="text-muted-foreground/60">{ghostShown.text}</span>
          )}
        </div>
      )}
      <textarea
        ref={textareaRef}
        value={text}
        onChange={onChange}
        onSelect={(e) => onSelect(e.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
        rows={1}
        maxLength={4000}
        autoFocus={autoFocus}
        enterKeyHint="send"
        // WKWebView's own autocorrect (a grey bubble repeating the word) and red underline fight ours: liveFix is the only corrector.
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        autoComplete="off"
        dir={nextShown && !text ? (hasArabic(nextShown) ? "rtl" : "ltr") : "auto"}
        role="combobox"
        aria-expanded={slashOpen || optionsOpen}
        aria-controls={slashOpen ? listId : optionsOpen ? optionsId : undefined}
        aria-activedescendant={slashOpen ? slashOptionId(listId, slashAt) : optionsOpen && optionAtShown !== null ? slashOptionId(optionsId, optionAtShown) : undefined}
        aria-autocomplete="list"
        placeholder={talking ? "" : !text && nextShown ? nextShown : t(copy.placeholder)}
        aria-label={t(copy.placeholder)}
        className={cn(
          "relative block w-full resize-none bg-transparent px-1 py-2 text-[17px] leading-6 outline-none placeholder:text-muted-foreground",
          talking && "absolute inset-0 h-full text-transparent caret-transparent",
        )}
      />
    </div>
  );
}
