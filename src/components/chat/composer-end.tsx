import { useRef, type MutableRefObject, type RefObject } from "react";
import { ArrowUpIcon, SettingsIcon, SquareIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Locale } from "@/components/local/config";
import { VoiceDictation } from "../voice/content";
import { ConverseButton } from "../voice/converse-button";
import type { Snapshot } from "../voice/hold-pure";
import { insertAt, replaceIfUnchanged } from "../voice/insert-pure";
import { copy } from "./config";
import { queueCopy } from "./queue-config";
import { ICON, RING_C } from "./composer-config";
import type { T } from "./composer-env";
import type { ComposerProps } from "./composer-props";

type Settings = NonNullable<ComposerProps["settings"]>;

/** The end of the line: live voice, then the one round button: stop, the composed start, the gear, or send. */
export function ComposerEnd({ lang, t, busy, voice, polish, setDraftNow, setText, dictated, textRef, textareaRef, pendingCaret, heardFull, onStop, composedShown, ring, settings, hasText, canQueue, onConverse }: {
  lang: Locale;
  t: T;
  busy: boolean;
  voice: ComposerProps["voice"];
  polish: ((v: string) => string) | undefined;
  setDraftNow: (d: string | null) => void;
  setText: (v: string) => void;
  dictated: MutableRefObject<string | null>;
  textRef: MutableRefObject<string>;
  /** The box: its caret is where the dictation (hold Space) lands. */
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** The caret to set once the next text is in the box. */
  pendingCaret: MutableRefObject<number | null>;
  heardFull: MutableRefObject<string | null>;
  onStop: () => void;
  composedShown: { sentence: string } | null | undefined | false;
  ring: number | null;
  settings: Settings | undefined;
  hasText: boolean;
  /** A message typed while a turn runs is queued: the send arrow stays beside Stop. */
  canQueue: boolean;
  /** Live voice mode asked for real work: the text is sent as a normal message. */
  onConverse: (text: string) => void;
}) {
  /** The caret and text when recording began; the dictation lands there while the box is unchanged. */
  const begun = useRef<{ start: number; end: number; text: string } | null>(null);
  /** The dictated words in the box and where, so the later cleanup can swap exactly them. */
  const placed = useRef<{ range: [number, number]; piece: string } | null>(null);
  // A held Space typed one (and may have autocorrected the word before it): the box goes back.
  const onUntype = (before: Snapshot) => {
    if (before.text === textRef.current) return;
    textRef.current = before.text;
    pendingCaret.current = before.start;
    setText(before.text);
  };
  const onBegin = (before?: Snapshot) => {
    if (before) {
      begun.current = before;
      return;
    }
    const el = textareaRef.current;
    begun.current = el ? { start: el.selectionStart, end: el.selectionEnd, text: textRef.current } : null;
  };
  const onTranscript = (v: string) => {
    const now = textRef.current;
    const b = begun.current;
    begun.current = null;
    // Typed since the press: the saved caret no longer points at the same place, so append.
    const at = b && b.text === now ? b : { start: now.length, end: now.length };
    const r = insertAt(now, at.start, at.end, v);
    if (r.text === now) return;
    dictated.current = v.trim() || dictated.current;
    heardFull.current = r.text;
    placed.current = { range: r.range, piece: v.trim() };
    pendingCaret.current = r.caret;
    setText(r.text);
  };
  const onCleaned = (heard: string, cleaned: string) => {
    const p = placed.current;
    // Sent already, or the words were edited, moved or replaced: the person's box wins.
    if (!p || p.piece !== heard.trim() || dictated.current !== p.piece) return;
    const el = textareaRef.current;
    const r = replaceIfUnchanged(textRef.current, p.range, p.piece, cleaned, el?.selectionStart);
    if (!r) return;
    placed.current = { range: r.range, piece: cleaned.trim() };
    dictated.current = cleaned.trim();
    heardFull.current = r.text;
    pendingCaret.current = r.caret;
    setText(r.text);
  };
  return (
    <>
    <span className="contents">
      {!busy && (
        <VoiceDictation
          lang={lang}
          context={voice}
          polish={polish}
          onDraft={setDraftNow}
          onBegin={onBegin}
          onUntype={onUntype}
          onTranscript={onTranscript}
          onCleaned={onCleaned}
        />
      )}
      {/* Always there: a call stays open while its own request runs (a message sent then waits in the queue). */}
      <ConverseButton lang={lang} context={voice} onHandoff={(_dept, text) => onConverse(text)} />
    </span>

    {busy ? (
      <>
        {canQueue && hasText && (
          <button
            type="submit"
            aria-label={t(queueCopy.queue)}
            title={t(queueCopy.queue)}
            className={cn(ICON, "bg-foreground/15 text-foreground hover:bg-foreground/25")}
          >
            <ArrowUpIcon className="size-5" strokeWidth={2.5} aria-hidden />
          </button>
        )}
        <button
          type="button"
          onClick={onStop}
          aria-label={t(copy.stop)}
          title={t(copy.stop)}
          className={cn(ICON, "bg-foreground text-background")}
        >
          <SquareIcon className="size-3.5 fill-current" aria-hidden />
        </button>
      </>
    ) : composedShown ? (
      <button
        type="button"
        onClick={settings?.onStart}
        aria-label={ring !== null ? t(copy.ringLabel) : t(copy.send)}
        title={ring !== null ? t(copy.ringLabel) : t(copy.send)}
        className={cn(ICON, "relative bg-foreground text-background hover:bg-foreground/85")}
      >
        <ArrowUpIcon className="size-5" strokeWidth={2.5} aria-hidden />
        {ring !== null && (
          // Drawn inside the button's own box: no layout shift. The progress already moves in steps under reduced motion, so no transition.
          <svg viewBox="0 0 36 36" aria-hidden className="pointer-events-none absolute inset-0 size-full -rotate-90">
            <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeOpacity="0.85" strokeWidth="2" strokeLinecap="round" strokeDasharray={`${ring * RING_C} ${RING_C}`} />
          </svg>
        )}
      </button>
    ) : settings?.available && !hasText ? (
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={settings.onToggle}
        aria-label={t(copy.settings)}
        title={t(copy.settings)}
        aria-expanded={settings.open}
        className={cn(ICON, "bg-foreground text-background hover:bg-foreground/85")}
      >
        <SettingsIcon className="size-5" aria-hidden />
      </button>
    ) : (
      <button
        type="submit"
        aria-label={t(copy.send)}
        title={t(copy.send)}
        disabled={!hasText}
        className={cn(
          ICON,
          "bg-foreground text-background hover:bg-foreground/85 disabled:bg-foreground/15 disabled:text-background",
        )}
      >
        <ArrowUpIcon className="size-5" strokeWidth={2.5} aria-hidden />
      </button>
    )}
    </>
  );
}
