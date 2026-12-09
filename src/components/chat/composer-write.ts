import { type Chip, firstOpenSlot } from "./keywords";
import { mergeAttachments, withReferences } from "./attach";
import { dirsOf } from "./mention-pure";
import type { ComposerEnv } from "./composer-env";

/**
 * The closures that write into the box: a filled prompt, a chip taken, a command sent, the picker, refine and the plus
 * actions. They are made in each render and read that render's values, as they did inside the component.
 */
export function composerWrite(env: ComposerEnv) {
  const { props, text, setText, setWritten, at, ed, fl } = env;
  const { busy, canSend, onAcceptChip, onDismissChip, onSend, onPickFormula, onRefine, settings } = props;
  const { repoChips, attached, setAttached, setNotice, setPlus } = at;
  const { ref, setCaret, beforeRefine, dismissed, setChip, refining, setRefining, setRefineError } = ed;
  const { setPickerOpen } = fl;

  /** Caret at the first open slot of a filled prompt (selected, so typing replaces it), else at the end. */
  const placeCaret = (out: string) =>
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      const slot = firstOpenSlot(out);
      el.setSelectionRange(slot ? slot[0] : out.length, slot ? slot[1] : out.length);
      setCaret(el.selectionStart);
    });
  /** A filled prompt replaces the draft; ⌘Z brings the draft back. */
  const writeFilled = (out: string) => {
    beforeRefine.current = { before: text, after: out };
    setWritten(out);
    placeCaret(out);
  };
  const acceptChip = async (c: Chip) => {
    // A route with no skill is only shown: there is nothing to put in the box.
    if (c.kind === "route") return;
    if (c.kind === "skill") {
      const out = `/${c.name} ${text}`;
      beforeRefine.current = { before: text, after: out };
      setWritten(out);
      placeCaret(out);
      return;
    }
    // The chip starts a request: the same private check a send makes comes first, and the attachments go with it.
    const refs = mergeAttachments([...repoChips, ...attached], []);
    const stop = canSend?.(text, attached.some((a) => a.kind === "crm")) ?? null;
    if (stop) return setNotice(stop);
    const out = await onAcceptChip?.(c, { text: withReferences(text, refs), dirs: dirsOf(refs) }).catch(() => null);
    if (out) writeFilled(out);
    else if (attached.length) setAttached([]);
  };
  const dismissChip = (c: Chip) => {
    if (c.kind === "formula") dismissed.current = c.id;
    setChip(null);
    onDismissChip?.(c);
  };
  /** Sends text as it stands (a command picked from the menu): the box empties like after Send. */
  const sendNow = (raw: string) => {
    if (busy) return;
    onSend(raw, "typed");
    dismissed.current = null;
    setText("");
    beforeRefine.current = null;
  };
  const refine = async (input: string = text) => {
    if (!onRefine || refining || !input.trim()) return;
    const before = input;
    setRefining(true);
    setRefineError(false);
    const out = await onRefine(before).catch(() => null);
    setRefining(false);
    if (!out) {
      setRefineError(true);
      return;
    }
    beforeRefine.current = { before, after: out };
    setWritten(out);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };
  const draftComposed = async () => {
    const out = await settings?.onDraftComposed?.().catch(() => null);
    if (out) writeFilled(out);
  };
  /** A bare `/model` opens the picker in place of a reply: the box empties (it held only the command) and the keyboard goes to the picker. */
  const openPicker = () => {
    setText("");
    beforeRefine.current = null;
    setPickerOpen(true);
  };
  const closePicker = () => {
    setPickerOpen(false);
    // The box gets the keyboard back, with whatever it holds.
    requestAnimationFrame(() => ref.current?.focus());
  };
  /** + → an action: the same fill a "/" pick makes. It writes the box and never sends. */
  const runAction = async (id: string) => {
    setPlus(false);
    const out = await onPickFormula?.(id).catch(() => null);
    if (out) writeFilled(out);
  };
  return { placeCaret, writeFilled, acceptChip, dismissChip, sendNow, refine, draftComposed, openPicker, closePicker, runAction };
}
