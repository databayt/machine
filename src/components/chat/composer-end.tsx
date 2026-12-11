import type { MutableRefObject } from "react";
import { ArrowUpIcon, SettingsIcon, SquareIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import type { Locale } from "@/components/local/config";
import { VoiceButton } from "../voice/content";
import { copy } from "./config";
import { queueCopy } from "./queue-config";
import { ICON, RING_C } from "./composer-config";
import type { T } from "./composer-env";
import type { ComposerProps } from "./composer-props";

type Settings = NonNullable<ComposerProps["settings"]>;

/** The end of the line: the mic (dictation), then the one round button: stop, the composed start, the gear, or send. */
export function ComposerEnd({ lang, t, busy, voice, polish, setDraftNow, setText, dictated, textRef, heardFull, onStop, composedShown, ring, settings, hasText, canQueue }: {
  lang: Locale;
  t: T;
  busy: boolean;
  voice: ComposerProps["voice"];
  polish: ((v: string) => string) | undefined;
  setDraftNow: (d: string | null) => void;
  setText: (v: string) => void;
  dictated: MutableRefObject<string | null>;
  textRef: MutableRefObject<string>;
  heardFull: MutableRefObject<string | null>;
  onStop: () => void;
  composedShown: { sentence: string } | null | undefined | false;
  ring: number | null;
  settings: Settings | undefined;
  hasText: boolean;
  /** A message typed while a turn runs is queued: the send arrow stays beside Stop. */
  canQueue: boolean;
}) {
  return (
    <>
    {!busy && (
      <span className="contents">
        <VoiceButton
          lang={lang}
          context={voice}
          polish={polish}
          onDraft={setDraftNow}
          onTranscript={(v) => {
            dictated.current = v.trim() || dictated.current;
            const base = textRef.current.trim();
            const next = base ? `${base} ${v}` : v;
            heardFull.current = next;
            setText(next);
          }}
        />
      </span>
    )}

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
