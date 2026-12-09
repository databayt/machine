import { useEffect, useMemo, useRef, useState } from "react";

import { maskTags } from "./mention-pure";
import type { Chip } from "./keywords";
import type { ComposerProps } from "./composer-props";

/**
 * The box's own refs and edit state: the textarea and form, the press outside that closes the settings panel, refine, the
 * caret, the masked text and the probe chip. (Hooks `ref`..`probeRef` of the composer, in their original order.)
 */
export function useComposerEdit(text: string, settings: ComposerProps["settings"], onProbe: ComposerProps["onProbe"]) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const settingsOpen = !!settings?.open;
  const closeSettings = useRef(settings?.onToggle);
  closeSettings.current = settings?.onToggle;
  /** A press anywhere outside the box (and outside a menu it popped up) closes the settings panel. */
  useEffect(() => {
    if (!settingsOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || formRef.current?.contains(target)) return;
      if (target.closest("[data-radix-popper-content-wrapper],[data-radix-portal],[role='menu'],[role='listbox'],[role='dialog']")) return;
      closeSettings.current?.();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [settingsOpen]);
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState(false);
  /** The text before the last refine, and what refine wrote: ⌘Z swaps back while it is untouched. */
  const beforeRefine = useRef<{ before: string; after: string } | null>(null);
  const [caret, setCaret] = useState(0);
  /** The text with its "@" tags blanked: skills, terms, probes and completions read the words, never a path. */
  const plain = useMemo(() => maskTags(text), [text]);
  const [chip, setChip] = useState<Chip | null>(null);
  /** A formula the person dismissed with Esc stays quiet until the box empties or is sent. */
  const dismissed = useRef<string | null>(null);
  const probeSeq = useRef(0);
  /** Text the composer wrote itself (a fill, refine, Tab): never probed again. */
  const skipProbe = useRef<string | null>(null);
  const probeRef = useRef(onProbe);
  probeRef.current = onProbe;
  return { ref, formRef, refining, setRefining, refineError, setRefineError, beforeRefine, caret, setCaret, plain, chip, setChip, dismissed, probeSeq, skipProbe, probeRef };
}
