import type { Chip } from "./keywords";
import { copy } from "./config";
import type { T } from "./composer-env";

type Offer = { kind: string; term: string };

/** The two small buttons that float above the box: Tab takes the chip, and "focus here" for a repo or block the text names. */
export function ComposerOffers({ chipShown, focusOffer, busy, isAr, t, onAcceptChip, onFocusHere }: {
  chipShown: Chip | null;
  focusOffer: Offer | null;
  busy: boolean;
  isAr: boolean;
  t: T;
  onAcceptChip: (c: Chip) => void;
  onFocusHere?: (kind: "repo" | "block", term: string) => void;
}) {
  return (
    <>
    {chipShown && chipShown.kind !== "route" && (
      <button
        type="button"
        tabIndex={-1}
        onMouseDown={(e) => {
          e.preventDefault();
          onAcceptChip(chipShown);
        }}
        aria-label={t(copy.chipLabel)}
        dir={isAr ? "rtl" : "ltr"}
        className="absolute bottom-full start-5 mb-1.5 flex max-w-[calc(100%-2.5rem)] items-center gap-1.5 text-xs text-muted-foreground/80"
      >
        <span aria-hidden>⇥</span>
        <span>{t(copy.chipTab)}</span>
        <span aria-hidden>·</span>
        <span className="truncate" dir="auto">
          {chipShown.kind === "skill"
            ? [`/${chipShown.name}`, ...(chipShown.detail ?? [])].join(" · ")
            : [chipShown.label, ...chipShown.facts].join(" · ")}
        </span>
      </button>
    )}
    {focusOffer && onFocusHere && !busy && (focusOffer.kind === "repo" || focusOffer.kind === "block") && (
      <button
        type="button"
        tabIndex={-1}
        onMouseDown={(e) => {
          e.preventDefault();
          onFocusHere(focusOffer.kind as "repo" | "block", focusOffer.term);
        }}
        dir={isAr ? "rtl" : "ltr"}
        className="absolute bottom-full end-5 mb-1.5 flex max-w-[45%] items-center gap-1.5 text-xs text-muted-foreground/80 transition-colors hover:text-foreground"
      >
        <span aria-hidden>⌖</span>
        <span className="truncate" dir="auto">
          {t(copy.focusHere).replace("{term}", focusOffer.term)}
        </span>
      </button>
    )}
    </>
  );
}
