import { useEffect } from "react";

import { completeTerm } from "../gate/spell";
import { cleanOptions } from "../intent/pure";
import { readableRefs } from "./private-pure";
import { withReferences } from "./attach";
import { lastWord } from "./live-pure";
import { boundaryOf, clockFor, pauseFor, shortPauseFor } from "./pause-pure";
import type { Attach, Edit, Fields } from "./composer-env";
import type { ComposerProps } from "./composer-props";

/**
 * Ghost text: after the short pause the pool completes the line under a caret that is at the end. The reading of the request
 * (what it still lacks, and the options for it) waits for the long pause and a word boundary, so nothing pops mid-word; its
 * rows stay on screen while the next answer is on its way. A stale answer is dropped; a slash command, a long text and an
 * empty box have none.
 */
export function useComposerGhost(text: string, props: Pick<ComposerProps, "ghost" | "spell" | "hint">, at: Attach, ed: Edit, fl: Fields) {
  const { ghost, spell, hint } = props;
  const { repoChips, attached } = at;
  const { plain, caret, skipProbe, ref } = ed;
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
    const clock = clockFor(ref);
    let retry: ReturnType<typeof setTimeout> | undefined;
    const complete = setTimeout(() => {
      void Promise.resolve(ghostRef.current?.(line) ?? null)
        .catch(() => null)
        .then((g) => {
          if (seq !== ghostSeq.current) return;
          if (g) return setGhostText({ forText: text, text: g });
          // The pool has nothing: complete the word under the caret from the known terms (a skill, repo or block name).
          const sp = spellRef.current;
          const done = sp ? completeTerm(lastWord(line), sp.known) : null;
          if (done?.tail) return setGhostText({ forText: text, text: done.tail });
          // No completion: the reading's own grey words stay if it has already answered for this text, else nothing.
          setGhostText((prev) => (prev && prev.forText === text && prev.hint ? prev : null));
        });
    }, shortPauseFor(clock.gaps));
    const reading = boundaryOf(text, clock)
      ? setTimeout(() => {
          // The references go with the text as they would be sent, so an attachment or a picked repo counts as it does on Send.
          const said = Promise.resolve(hintRef.current?.(withReferences(plain, [...repoChips, ...readableRefs(attached)])) ?? null).catch(() => null);
          void said.then((read) => {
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
            // What the request still lacks, said in grey (a hint, never inserted), unless a completion is already shown. An
            // optional detail has no grey words: its options show alone.
            setGhostText((prev) => {
              if (prev && prev.forText === text && !prev.hint) return prev;
              return read?.label ? { forText: text, text: (/\s$/.test(text) ? "" : " ") + read.label, hint: true } : null;
            });
          });
        }, pauseFor(clock.gaps))
      : undefined;
    return () => {
      clearTimeout(complete);
      if (reading) clearTimeout(reading);
      if (retry) clearTimeout(retry);
    };
  }, [text, caret, ghosting, repoChips, attached, intentTick]);
}
