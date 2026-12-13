import { restOf } from "./suggest-pure";
import type { ComposerBase } from "./composer-env";
import type { GhostText } from "./use-composer-fields";

/** What is on show for this text: the composed chip, the grey next message, the ghost completion, the asked detail and its options. */
export function composerShown(b: ComposerBase) {
  const { props, text, ed, fl, mn } = b;
  const { settings, busy, next, chip: topChip } = props;
  const { caret } = ed;
  const { overflowing, voiceDraft, ghostText, intent, optionAt, nextOff } = fl;
  const { slashOpen } = mn;
  const hasText = !!text.trim();
  /** The open panel composes a request and the box is empty: the chip line shows and the round button sends it. */
  const ring = settings?.progress === null || settings?.progress === undefined ? null : Math.min(1, Math.max(0, settings.progress));
  const composedShown = settings?.open && settings.composed && !hasText && !busy ? settings.composed : null;
  /** The suggested next message, or what is left of it: never over a menu, a dictation or an attached draft, and not again once Esc closed it. */
  const nextRest = next && next !== nextOff && !topChip ? restOf(next, text) : null;
  const nextShown = nextRest && caret === text.length && !overflowing && !slashOpen && !composedShown && !busy && voiceDraft === null ? nextRest : null;
  /** The ghost completion: only for the text it was asked for, with the caret at the end, and nothing else open. */
  const ghostShown: GhostText | null =
    nextShown && text ? { forText: text, text: nextShown } : ghostText && ghostText.forText === text && caret === text.length && !overflowing && !slashOpen && !composedShown && !busy && voiceDraft === null ? ghostText : null;
  /** The detail the box asks, for this text: only with the caret at the end, and nothing else open. */
  const intentShown =
    intent && intent.forText === text && caret === text.length && !overflowing && !slashOpen && !composedShown && !busy && voiceDraft === null ? intent : null;
  const optionsShown = intentShown?.options ?? [];
  const optionsOpen = optionsShown.length > 0;
  const optionAtShown = optionAt !== null && optionAt < optionsShown.length ? optionAt : null;
  return { hasText, ring, composedShown, nextShown, ghostShown, intentShown, optionsShown, optionsOpen, optionAtShown };
}
