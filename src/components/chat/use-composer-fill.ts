import { useEffect } from "react";

import type { Edit } from "./composer-env";
import type { Fill } from "./composer-props";

/**
 * A starter fills the box and an option's brief replaces it; the caret goes to its end so the person carries on typing.
 * `refine` is read when the effect runs (the refine closure is made after the hooks, as before).
 */
export function useComposerFill(initialText: string | undefined, fill: Fill | null | undefined, ed: Edit, setWritten: (v: string) => void, refine: (text: string) => Promise<void>) {
  const { ref, beforeRefine } = ed;
  // A starter fills the box; the caret goes to its end so the person carries on typing.
  useEffect(() => {
    const el = ref.current;
    if (el && initialText)
      el.setSelectionRange(el.value.length, el.value.length);
  }, [initialText]);

  // An option's brief replaces the box; the caret goes to its end so the person edits on.
  useEffect(() => {
    if (!fill) return;
    beforeRefine.current = null;
    setWritten(fill.text);
    if (fill.text && fill.refine) void refine(fill.text);
    if (fill.focus) {
      requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      });
    }
  }, [fill]);
}
