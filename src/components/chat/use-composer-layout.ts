import { useEffect, useLayoutEffect, useState } from "react";

import type { Edit, Fields } from "./composer-env";
import { MAX_HEIGHT_PX } from "./composer-config";

/**
 * Where the caret goes after a fix, the flash timer, and the box's height. (Hooks `pendingCaret` effect..sizing effect of the
 * composer, in their original order.)
 */
export function useComposerLayout(text: string, busy: boolean, ed: Edit, fl: Fields) {
  const { ref } = ed;
  const { pendingCaret, flashTimer, voiceDraft, setOverflowing } = fl;
  // A fix wrote the text: the caret goes where the fix says, not to the end.
  useLayoutEffect(() => {
    const at = pendingCaret.current;
    const el = ref.current;
    if (at === null || !el) return;
    pendingCaret.current = null;
    el.setSelectionRange(at, at);
  }, [text]);
  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  // The questions hide the box (it stays mounted): out of sight it measures 0, so it is measured again when it comes back.
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSeen(el.offsetWidth > 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // `field-sizing: content` is not in Safari yet.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !el.offsetWidth) return;
    // While a dictation draft is on screen the sizer under the box sets the height (the textarea fills it).
    if (voiceDraft !== null && !busy) {
      el.style.height = "";
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
    setOverflowing(el.scrollHeight > MAX_HEIGHT_PX);
  }, [text, voiceDraft, busy, seen]);
}
