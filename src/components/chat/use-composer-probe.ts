import { useEffect } from "react";

import { shouldProbe } from "./keywords";
import { boundaryOf, clockFor, pauseFor } from "./pause-pure";
import type { Edit } from "./composer-env";
import type { ComposerProps } from "./composer-props";

/**
 * After the long pause, and only at a word boundary, the station reads the draft; a stale answer is dropped. Text the
 * composer wrote itself, a slash command and short drafts are never probed. Mid-word the chip on screen is left as it is.
 */
export function useComposerProbe(text: string, onProbe: ComposerProps["onProbe"], ed: Edit) {
  const { plain, probeSeq, skipProbe, setChip, probeRef, dismissed, ref } = ed;
  const probing = !!onProbe;
  useEffect(() => {
    const seq = ++probeSeq.current;
    if (!probing || text === skipProbe.current || !shouldProbe(plain)) {
      setChip(null);
      return;
    }
    const clock = clockFor(ref);
    if (!boundaryOf(text, clock)) return;
    const h = setTimeout(() => {
      void probeRef
        .current?.(plain)
        .catch(() => null)
        .then((c) => {
          if (seq !== probeSeq.current) return;
          setChip(c && !(c.kind === "formula" && c.id === dismissed.current) ? c : null);
        });
    }, pauseFor(clock.gaps));
    return () => clearTimeout(h);
  }, [text, probing]);
  useEffect(() => {
    if (!text.trim()) dismissed.current = null;
  }, [text]);
}
