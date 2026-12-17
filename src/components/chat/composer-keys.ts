import { recordReject } from "../gate/actions";
import { hasArabic, moveHighlight } from "../intent/pure";
import { takesSuggestion } from "./suggest-pure";
import { clockFor, nextWord, noteKey } from "./pause-pure";
import { liveFix, pairKey, undoFix } from "./live-pure";
import type { SlashEntry } from "./keywords";
import { onClaudeLane } from "./native-pure";
import { cycleMode } from "./permission-mode";
import { modeLine } from "./permission-pure";
import { readTarget } from "./target-pure";
import { onEdgeLine, recallStep } from "./recall-pure";
import type { ComposerEnv } from "./composer-env";
import type { composerWrite } from "./composer-write";
import type { composerOptions } from "./composer-options";

/** The textarea's two handlers: a change (autocorrect on a word boundary) and a key (undo, menus, completions, options, send). */
export function composerKeys(
  env: ComposerEnv,
  w: ReturnType<typeof composerWrite>,
  o: ReturnType<typeof composerOptions>,
  pickSlash: (e: SlashEntry, clicked?: boolean) => Promise<void>,
  submit: () => void,
) {
  const { props, text, setText, setWritten, ed, fl, mn, mk, sh } = env;
  const { settings, next, onNextUsed, history } = props;
  const { ref, setCaret, setRefineError, beforeRefine } = ed;
  const { recall, spellRef, textRef, applied, setFlash, pendingCaret, flashTimer, setSlashIdx, setSlashOff, setNextOff, setGhostText, setOptionAt } = fl;
  const { slashOpen, slashItems, slashAt, menu, slashKey } = mn;
  const { chipShown } = mk;
  const { nextShown, composedShown, ghostShown, intentShown, optionsOpen, optionAtShown, optionsShown } = sh;
  const { acceptChip, dismissChip, draftComposed } = w;
  const { pickOption, skipSlot } = o;
  const onChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value;
    // The key's time feeds the pause clock the ghost, the reading and the probe wait on. A ref: no render.
    const clock = clockFor(ref);
    const now = performance.now();
    clock.gaps = noteKey(clock.gaps, now, clock.last);
    clock.last = now;
    clock.known = spellRef.current?.known;
    let out = next;
    let at = e.target.selectionStart;
    // Autocorrect on a word boundary (a space or punctuation just typed). Not mid-IME, not a paste.
    const sp = spellRef.current;
    const fix = sp?.vocab && !(e.nativeEvent as InputEvent).isComposing ? liveFix(textRef.current, next, at, sp.vocab, sp.known, sp.rejected) : null;
    applied.current = fix ? fix.applied : null;
    setFlash(null);
    if (fix) {
      out = fix.text;
      at = fix.caret;
      pendingCaret.current = at;
      setFlash([fix.fix.start, fix.fix.end]);
      if (flashTimer.current) clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlash(null), 300);
    }
    setText(out);
    setCaret(at);
    setRefineError(false);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // shift+tab, as in Claude Code: the next permission mode for this chat. Other agents have none, so there it moves the focus as ever.
    if (e.key === "Tab" && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && onClaudeLane(readTarget())) {
      e.preventDefault();
      void cycleMode().then((m) => env.at.setNotice(modeLine(m, env.props.lang === "ar")));
      return;
    }
    const undo = beforeRefine.current;
    if (e.key === "z" && (e.metaKey || e.ctrlKey) && !e.shiftKey && undo && text === undo.after) {
      e.preventDefault();
      beforeRefine.current = null;
      setWritten(undo.before);
      return;
    }
    // Mid-composition (IME) every key belongs to the input method.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    // Backspace right after an autocorrect puts the original word back, and the pair is not offered again.
    if (e.key === "Backspace" && !e.metaKey && !e.ctrlKey && !e.altKey && e.currentTarget.selectionStart === e.currentTarget.selectionEnd) {
      const back = undoFix(e.currentTarget.value, e.currentTarget.selectionStart, applied.current);
      if (back) {
        e.preventDefault();
        applied.current = null;
        spellRef.current?.rejected.add(pairKey(back.from, back.to));
        spellRef.current?.rejected.add(pairKey(back.from.toLowerCase(), back.to.toLowerCase()));
        void recordReject(back.from, back.to, "typed");
        pendingCaret.current = back.caret;
        setFlash(null);
        setText(back.text);
        setCaret(back.caret);
        return;
      }
    }
    if (slashOpen) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const n = slashItems.length;
        setSlashIdx((slashAt + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
        return;
      }
      // A command typed out in full ("/model") is sent by Enter, so a bare /model shows the current choice; Tab still picks.
      // The same for "/model " with nothing after it and no row chosen: Enter must not pick the first row by accident.
      const bare = !!menu && (menu.exact || (menu.kind === "argument" && !menu.fragment.trim() && slashAt === 0));
      if ((e.key === "Enter" && !bare) || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        void pickSlash(slashItems[slashAt]!);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setSlashOff(slashKey);
        return;
      }
    }
    // ArrowUp in an empty box brings back this chat's last prompt, and goes on back; ArrowDown goes forward. Edit one and it is a draft again.
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && history?.length && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const el = e.currentTarget;
      const out = el.selectionStart === el.selectionEnd ? recallStep(recall.current, e.key, text, history, onEdgeLine(text, el.selectionStart, e.key)) : null;
      if (out) {
        e.preventDefault();
        recall.current = out.state;
        applied.current = null;
        pendingCaret.current = out.text.length;
        setWritten(out.text);
        requestAnimationFrame(() => {
          const box = ref.current;
          if (!box) return;
          box.setSelectionRange(out.text.length, out.text.length);
          setCaret(out.text.length);
        });
        return;
      }
    }
    if (nextShown && next && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const el = e.currentTarget;
      if (takesSuggestion(e.key, hasArabic(next)) && el.selectionStart === el.selectionEnd) {
        e.preventDefault();
        const full = text + nextShown;
        applied.current = null;
        pendingCaret.current = full.length;
        setText(full);
        setCaret(full.length);
        onNextUsed?.();
        return;
      }
      if (e.key === "Escape" && !settings?.open) {
        e.preventDefault();
        e.stopPropagation();
        setNextOff(next);
        return;
      }
    }
    if (composedShown && e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      void draftComposed();
      return;
    }
    if (chipShown && chipShown.kind !== "route" && e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      void acceptChip(chipShown);
      return;
    }
    // ⌥→ (⌘→ on a Mac) takes only the next word of the completion, with its leading space. Only from the end of the text.
    // In Arabic the text runs right to left, so forward is ←.
    const forward = ghostShown && hasArabic(ghostShown.text) ? "ArrowLeft" : "ArrowRight";
    if (ghostShown && !ghostShown.hint && e.key === forward && (e.altKey || e.metaKey) && !e.ctrlKey && !e.shiftKey) {
      const el = e.currentTarget;
      if (el.selectionStart === el.selectionEnd && el.selectionEnd === el.value.length) {
        e.preventDefault();
        const word = nextWord(ghostShown.text);
        const full = text + word;
        const rest = ghostShown.text.slice(word.length);
        applied.current = null;
        pendingCaret.current = full.length;
        setText(full);
        setGhostText(rest.trim() ? { forText: full, text: rest } : null);
        requestAnimationFrame(() => {
          const box = ref.current;
          if (!box) return;
          box.setSelectionRange(full.length, full.length);
          setCaret(full.length);
        });
        return;
      }
    }
    if (ghostShown && !ghostShown.hint && e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const at = text + ghostShown.text;
      setText(at);
      setGhostText(null);
      requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        el.setSelectionRange(at.length, at.length);
        setCaret(at.length);
      });
      return;
    }
    if (chipShown && e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      dismissChip(chipShown);
      return;
    }
    // The gear and send never show together, so with text in the box Escape closes the panel.
    if (settings?.open && e.key === "Escape") {
      e.preventDefault();
      settings.onToggle();
      return;
    }
    // The options of the detail being asked: after every key above, so a menu, a chip or a completion keeps its own keys.
    if (intentShown && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const el = e.currentTarget;
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.shiftKey && optionsOpen) {
        // Down enters the options only from the end of the text; once inside, both arrows move.
        const atEnd = el.selectionStart === el.selectionEnd && el.selectionEnd === el.value.length;
        const to = optionAtShown !== null || (e.key === "ArrowDown" && atEnd) ? moveHighlight(optionAtShown, optionsShown.length, e.key) : undefined;
        if (to !== undefined) {
          e.preventDefault();
          setOptionAt(to);
          return;
        }
      }
      // Enter picks a highlighted row and nothing else: with no row highlighted it sends.
      if (e.key === "Enter" && !e.shiftKey && optionAtShown !== null) {
        e.preventDefault();
        pickOption(optionAtShown);
        return;
      }
      // Tab picks the highlighted row, else the first, when no chip and no completion is on offer.
      if (e.key === "Tab" && !e.shiftKey && optionsOpen && !chipShown && !(ghostShown && !ghostShown.hint)) {
        e.preventDefault();
        pickOption(optionAtShown ?? 0);
        return;
      }
      // After the chip's own Escape: the detail is passed over.
      if (e.key === "Escape" && (optionsOpen || ghostShown?.hint)) {
        e.preventDefault();
        e.stopPropagation();
        skipSlot();
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };
  return { onChange, onKeyDown };
}
