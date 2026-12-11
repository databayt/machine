import { useId, useRef, useState } from "react";

import type { IntentHint, IntentOption } from "../intent/types";
import type { AppliedFix } from "./live-pure";
import type { ComposerProps } from "./composer-props";
import { IDLE, type Recall } from "./recall-pure";

export type GhostText = { forText: string; text: string; hint?: boolean };
export type IntentRead = { forText: string; hint: IntentHint; options: IntentOption[] };

/**
 * The menu, ghost, intent and dictation state of the box. (Hooks `slashIdx`..`heardFull` of the composer, in their
 * original order.)
 */
export function useComposerFields(text: string, ghost: ComposerProps["ghost"], hint: ComposerProps["hint"], spell: ComposerProps["spell"]) {
  const [slashIdx, setSlashIdx] = useState(0);
  const [slashOff, setSlashOff] = useState<string | null>(null);
  /** The model picker is open (a bare `/model`): it takes the menu's place and the keyboard until it closes. */
  const [pickerOpen, setPickerOpen] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const listId = useId();

  /** The last dictated piece: the next send is `voice` while the box still holds it. */
  const dictated = useRef<string | null>(null);
  /** ArrowUp recall: which earlier prompt of this chat the box shows (none: the box is the person's own). */
  const recall = useRef<Recall>(IDLE);
  /** The completion shown after the caret, for the text it was asked for. */
  const [ghostText, setGhostText] = useState<GhostText | null>(null);
  const ghostSeq = useRef(0);
  const [nextOff, setNextOff] = useState<string | null>(null);
  const ghostRef = useRef(ghost);
  ghostRef.current = ghost;
  const hintRef = useRef(hint);
  hintRef.current = hint;
  /** The detail the box asks, and its options, for the text they were asked for. */
  const [intent, setIntent] = useState<IntentRead | null>(null);
  /** The highlighted option (null: the caret is in the text). */
  const [optionAt, setOptionAt] = useState<number | null>(null);
  /** A skip asks again for the same text. */
  const [intentTick, setIntentTick] = useState(0);
  const optionsId = useId();
  const textRef = useRef(text);
  textRef.current = text;
  const spellRef = useRef(spell);
  spellRef.current = spell;
  /** The last autocorrect: Backspace right after it puts the original word back. */
  const applied = useRef<AppliedFix | null>(null);
  /** The caret to set once the text a fix wrote is in the box. */
  const pendingCaret = useRef<number | null>(null);
  /** The word just fixed, flashed for 300 ms. */
  const [flash, setFlash] = useState<[number, number] | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The live grey draft while dictating; appended at the end of the box like the final text. */
  const [voiceDraft, setVoiceDraft] = useState<string | null>(null);
  /** The text as the dictation left it, to learn what the person changed before sending. */
  const heardFull = useRef<string | null>(null);
  return {
    slashIdx, setSlashIdx, slashOff, setSlashOff, pickerOpen, setPickerOpen, overflowing, setOverflowing, listId, dictated, recall,
    ghostText, setGhostText, ghostSeq, nextOff, setNextOff, ghostRef, hintRef, intent, setIntent, optionAt, setOptionAt,
    intentTick, setIntentTick, optionsId, textRef, spellRef, applied, pendingCaret, flash, setFlash, flashTimer, voiceDraft, setVoiceDraft, heardFull,
  };
}
