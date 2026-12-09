import { useEffect } from "react";

import { completeTerm } from "../gate/spell";
import { cleanOptions } from "../intent/pure";
import { readableRefs } from "./private-pure";
import { withReferences } from "./attach";
import { lastWord } from "./live-pure";
import type { Attach, Edit, Fields } from "./composer-env";
import type { ComposerProps } from "./composer-props";

/**
 * Ghost text: 150 ms after the last key, the pool completes the line under a caret that is at the end. A stale
 * answer is dropped; a slash command, a long text and an empty box have none. The reading of the request (what it still
 * lacks, and the options for it) is asked in the same pause and shows whatever the completion is.
 */
export function useComposerGhost(text: string, props: Pick<ComposerProps, "ghost" | "spell" | "hint">, at: Attach, ed: Edit, fl: Fields) {
  const { ghost, spell, hint } = props;
  const { repoChips, attached } = at;
  const { plain, caret, skipProbe } = ed;
  const { ghostSeq, setGhostText, setIntent, setOptionAt, hintRef, ghostRef, spellRef, intentTick } = fl;
  const ghosting = !!ghost || !!spell || !!hint;
  useEffect(() => {
    const seq = ++ghostSeq.current;
    const line = plain.slice(plain.lastIndexOf("\n") + 1);
    if (!ghosting || caret !== text.length || text.startsWith("/") || line.trim().length < 2 || text.length > 400 || text === skipProbe.current) {
      setGhostText(null);
      setIntent(null);
      return;
    }
    let retry: ReturnType<typeof setTimeout> | undefined;
    const h = setTimeout(() => {
      // The references go with the text as they would be sent, so an attachment or a picked repo counts as it does on Send.
      const said = Promise.resolve(hintRef.current?.(withReferences(plain, [...repoChips, ...readableRefs(attached)])) ?? null).catch(() => null);
      void Promise.all([Promise.resolve(ghostRef.current?.(line) ?? null).catch(() => null), said]).then(([g, read]) => {
        if (seq !== ghostSeq.current) return;
        const options = read ? cleanOptions(read.options) : [];
        setIntent(read ? { forText: text, hint: read, options } : null);
        setOptionAt(null);
        // The source may still be warming: one more ask for the options, if the text has not changed since.
        if (read && !options.length && read.retry) {
          retry = setTimeout(() => {
            void read.retry?.().then((more) => {
              if (seq !== ghostSeq.current) return;
              const next = cleanOptions(more);
              if (next.length) setIntent({ forText: text, hint: read, options: next });
            });
          }, 400);
        }
        if (g) return setGhostText({ forText: text, text: g });
        // The pool has nothing: complete the word under the caret from the known terms (a skill, repo or block name).
        const sp = spellRef.current;
        const done = sp ? completeTerm(lastWord(line), sp.known) : null;
        if (done?.tail) return setGhostText({ forText: text, text: done.tail });
        // Nothing to complete: what the request still lacks, said in grey (a hint, never inserted). An optional detail has no
        // grey words: its options show alone.
        setGhostText(read?.label ? { forText: text, text: (/\s$/.test(text) ? "" : " ") + read.label, hint: true } : null);
      });
    }, 150);
    return () => {
      clearTimeout(h);
      if (retry) clearTimeout(retry);
    };
  }, [text, caret, ghosting, repoChips, attached, intentTick]);
}
