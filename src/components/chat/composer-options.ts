import { applyOption } from "../intent/pure";
import type { ComposerEnv } from "./composer-env";

/** The options of the detail the box asks: a pick writes its words, a skip passes over the detail. */
export function composerOptions(env: ComposerEnv) {
  const { props, text, setText, ed, fl, sh } = env;
  const { busy, onPickOption, onSkipSlot } = props;
  const { ref, setCaret, beforeRefine } = ed;
  const { intent, applied, setFlash, pendingCaret, setOptionAt, setIntent, setIntentTick } = fl;
  const { optionsShown, intentShown } = sh;
  /** A pick writes its words after the text (the half-typed word it completes is cut), and the caret goes to the end of it. */
  const pickOption = (i: number) => {
    const o = optionsShown[i];
    const slot = intentShown?.hint.slot;
    if (!o || !slot || busy) return;
    const next = applyOption(text, o);
    applied.current = null;
    beforeRefine.current = null;
    setFlash(null);
    pendingCaret.current = next.length;
    setText(next);
    setCaret(next.length);
    setOptionAt(null);
    setIntent(null);
    onPickOption?.(slot, o);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
      setCaret(next.length);
    });
  };
  /** Passes over the detail being asked: it is not asked again for this message, and the next one is. */
  const skipSlot = () => {
    const slot = (intentShown ?? intent)?.hint.slot;
    if (!slot) return;
    onSkipSlot?.(slot);
    setIntent(null);
    setOptionAt(null);
    setIntentTick((n) => n + 1);
  };
  return { pickOption, skipSlot };
}
