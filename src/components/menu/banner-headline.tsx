"use client";

// menu — the banner's headline: the sentence as a list of letters, how it leaves (the smoke) and how it
// sorts itself in (the scramble). Remounted per item by the caller, so the scramble restarts by construction.
import { useMemo } from "react";

import { clustersOf, useScramble } from "@/lib/use-scramble";
import { cn } from "@/lib/utils";

/**
 * The leave — the sentence evaporates: the whole line lifts and goes out of focus while the
 * letters fade one after another (the stagger is what makes it read as smoke, not a dissolve).
 * The spread is a TOTAL divided across the letters, so a long line and a short one take the same
 * time to go. Opacity is faster than the blur and lands first: the headline sits in a clipped box,
 * and a blur still carrying ink at the box edge would be cut off in a straight line.
 */
export const SMOKE_SPREAD_MS = 90;
export const SMOKE_FADE_MS = 130;
/** The last letter starts a full spread late; the cushion keeps the swap off that exact frame. */
export const SMOKE_MS = SMOKE_SPREAD_MS + SMOKE_FADE_MS + 20;

/**
 * What the noise is made of, per locale. Latin gibberish inside an Arabic line opens a
 * left-to-right run inside a right-to-left one, and bidi then moves it around as it flips.
 */
const ARABIC_CHARSET = "ابتثجحخدذرزسشصضطظعغفقكلمنهوي";
const LATIN_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export interface Piece {
  ch: string;
  bold: boolean;
}

/**
 * The sentence as a flat list of letters, each knowing whether it carries the weight. Every
 * template OPENS with an emphasised phrase, `**like this**`, with the data's `{mark}` inside it.
 * `{mark}` is substituted INSIDE each segment, after the split, so a title containing asterisks
 * cannot reopen the emphasis. Flat, because both motions run across the whole line.
 */
export function toPieces(template: string | undefined, mark: string): Piece[] {
  const clusters = (s: string, bold: boolean): Piece[] =>
    clustersOf(s).map((ch) => ({ ch, bold }));

  if (!template) return clusters(mark, true);

  if (template.includes("**")) {
    return template
      .split("**")
      .flatMap((seg, i) => clusters(seg.replace("{mark}", mark), i % 2 === 1));
  }

  const [before, after] = template.split("{mark}");
  if (after === undefined) return clusters(template, false);

  return [...clusters(before + mark, true), ...clusters(after, false)];
}

/**
 * The headline, and both of its motions. Remounted per item (the caller keys it), so the scramble
 * restarts by construction rather than by resetting refs.
 *
 * Every letter is its own span. Arabic still joins across them — shaping runs over the inline run,
 * not per element — and the two properties animated here, `opacity` and `filter`, do not affect
 * it. `display: inline-block` DOES break the joining, which is why the lift is one `translate` on
 * the block and never a per-letter one.
 */
export function SortingHeadline({
  pieces,
  leaving,
  locale,
  suffix,
  hug,
}: {
  pieces: Piece[];
  leaving: boolean;
  locale: string;
  /** Muted text after the sentence, like GitHub's `#123` (not scrambled). */
  suffix?: string;
  /** As tall as its own lines, for a headline with something right under it; else two lines are kept. */
  hug?: boolean;
}) {
  const charset = locale === "en" ? LATIN_CHARSET : ARABIC_CHARSET;
  const plain = pieces.map((p) => p.ch).join("");

  const chars = useMemo(() => pieces.map((p) => p.ch), [pieces]);
  const { shown } = useScramble(chars, charset);

  // Divided across the sentence, so the leave takes the same time whatever the copy is.
  const stagger = SMOKE_SPREAD_MS / Math.max(1, pieces.length);

  return (
    <h2
      aria-label={plain}
      className={cn(
        "relative overflow-hidden leading-[1.35] text-balance",
        "text-xl font-light sm:text-2xl",
        !hug && "min-h-[2.7em]",
        // `translate`, not `transform` — Tailwind v4 sets the standalone CSS property, so a
        // transition list naming `transform` animates the blur and snaps the lift.
        "transition-[filter,translate] duration-200 ease-out motion-reduce:transition-none",
        leaving ? "-translate-y-1.5 blur-[6px]" : "translate-y-0 blur-none",
      )}
      style={{ fontFamily: '"thmanyah sans", sans-serif' }}
    >
      <span aria-hidden="true">
        {pieces.map((piece, i) => (
          <span
            key={i}
            className={cn(
              "transition-opacity ease-in motion-reduce:transition-none",
              piece.bold && "font-bold",
              leaving ? "opacity-0" : "opacity-100",
            )}
            style={{
              transitionDuration: `${SMOKE_FADE_MS}ms`,
              transitionDelay: leaving ? `${Math.round(i * stagger)}ms` : "0ms",
            }}
          >
            {shown[i] ?? piece.ch}
          </span>
        ))}
      </span>
      {suffix && (
        <span aria-hidden="true" className="ms-2 font-light text-muted-foreground">
          {suffix}
        </span>
      )}
    </h2>
  );
}
