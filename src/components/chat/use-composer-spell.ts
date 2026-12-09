import { useEffect, useRef } from "react";

import { spellFix } from "../spell/actions";
import type { Edit, Fields } from "./composer-env";
import { applySpell, spellTarget } from "./live-pure";

/**
 * On-the-fly English spelling: when a space or punctuation has just ended a word, Rust (`spell_fix`) is asked about it; if the
 * answer comes back while the word is still where it was, it is replaced the way a live fix is: Backspace right after puts
 * the original back (the `applied` ref), the caret stays, the word flashes 300 ms. A pair the person undid is not offered again.
 */
export function useComposerSpell(text: string, setText: (v: string) => void, ed: Edit, fl: Fields) {
  const { spellRef, textRef, applied, setFlash, pendingCaret, flashTimer } = fl;
  const prev = useRef(text);
  useEffect(() => {
    const before = prev.current;
    prev.current = text;
    const el = ed.ref.current;
    const sp = spellRef.current;
    if (!el || !sp || text === before) return;
    const target = spellTarget(before, text, el.selectionStart, sp.vocab, sp.known);
    if (!target) return;
    void spellFix(target.word).then((to) => {
      const cur = ed.ref.current;
      if (!to || !cur) return;
      const r = applySpell(textRef.current, cur.selectionStart, target, to, sp.rejected);
      if (!r) return;
      applied.current = r.applied;
      pendingCaret.current = r.caret;
      setFlash([r.applied.start, r.applied.end]);
      if (flashTimer.current) clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlash(null), 300);
      setText(r.text);
    });
  }, [text]);
}
