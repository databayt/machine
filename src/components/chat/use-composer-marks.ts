import { useCallback, useMemo } from "react";

import { detectTerms } from "../gate/spell";
import { underlineSpans } from "./keywords";
import { mergeSpans, polishDictation } from "./live-pure";
import type { Edit, Fields } from "./composer-env";
import type { ComposerProps } from "./composer-props";

/**
 * What the text names: repos, blocks, skills, subs, departments. They are underlined like skills; a repo or block that is
 * not the focused one offers a one-tap "focus here" (never a silent switch).
 */
export function useComposerMarks(text: string, busy: boolean, slashOpen: boolean, props: Pick<ComposerProps, "spell" | "skillMatches" | "repo" | "block">, ed: Edit, fl: Fields) {
  const { spell, skillMatches, repo, block } = props;
  const { plain, chip } = ed;
  const { overflowing, flash, setVoiceDraft } = fl;
  const chipShown = chip && chip.forText === text && !slashOpen && !busy ? chip : null;
  // The route's words travel on the chip; they count only while the chip still belongs to this text.
  const routeWords = chip && chip.forText === text ? chip.words : undefined;
  const detected = useMemo(() => (spell && text && !overflowing ? detectTerms(plain, spell.detect) : []), [spell, text, plain, overflowing]);
  const spans = useMemo(
    () =>
      !overflowing && text
        ? mergeSpans(underlineSpans(skillMatches ? skillMatches(plain) : [], plain, routeWords), detected.map((d) => [d.start, d.end] as [number, number]))
        : [],
    [skillMatches, text, plain, overflowing, routeWords, detected],
  );
  const focusOffer = useMemo(
    () => detected.find((d) => (d.kind === "repo" && d.term !== repo) || (d.kind === "block" && d.term !== block)) ?? null,
    [detected, repo, block],
  );
  const flashing = flash && !overflowing ? flash : null;
  const polish = useMemo(() => (spell?.vocab ? (v: string) => polishDictation(v, spell.vocab!, spell.known) : undefined), [spell]);
  const setDraftNow = useCallback((d: string | null) => setVoiceDraft(d), []);
  return { chipShown, spans, focusOffer, flashing, polish, setDraftNow };
}
