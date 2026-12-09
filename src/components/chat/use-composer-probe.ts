import { useEffect } from "react";

import { shouldProbe } from "./keywords";
import type { Edit } from "./composer-env";
import type { ComposerProps } from "./composer-props";

/**
 * After a pause the station reads the draft; a stale answer is dropped. Text the composer wrote
 * itself, a slash command and short drafts are never probed.
 */
export function useComposerProbe(text: string, onProbe: ComposerProps["onProbe"], ed: Edit) {
  const { plain, probeSeq, skipProbe, setChip, probeRef, dismissed } = ed;
  const probing = !!onProbe;
  useEffect(() => {
    const seq = ++probeSeq.current;
    if (!probing || text === skipProbe.current || !shouldProbe(plain)) {
      setChip(null);
      return;
    }
    const h = setTimeout(() => {
      void probeRef
        .current?.(plain)
        .catch(() => null)
        .then((c) => {
          if (seq !== probeSeq.current) return;
          setChip(c && !(c.kind === "formula" && c.id === dismissed.current) ? c : null);
        });
    }, 250);
    return () => clearTimeout(h);
  }, [text, probing]);
  useEffect(() => {
    if (!text.trim()) dismissed.current = null;
  }, [text]);
}
