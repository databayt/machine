// The contract, part: the film mirror and the voice's `now` note. contract.ts re-exports every name, so `@/lib/contract` is unchanged.
import { z } from "zod";

// ---- films -----------------------------------------------------------------------------------------
// POST /api/machine/films — a short summary of each film on this Mac's video ledger, so a teammate's voice on a Mac with no
// ledger can answer. Names match kun's `src/lib/machine/films.ts`. At most 50 films and 32 KB (400 / 413 above); only
// `https://cdn.databayt.org/` links are kept. No script text, no media, no local paths. The Rust `production` feature
// (`mirror.rs`) builds the body; it is sent only when the content changed since the last accepted push.

export const FILMS_MAX = 50;
export const FILMS_BODY_MAX_BYTES = 32 * 1024;
export const FILM_GATES = ["script", "look", "version", "publish"] as const;
export type FilmGate = (typeof FILM_GATES)[number];

const iso = z.string().refine((s) => Number.isFinite(Date.parse(s)));

export const filmSummarySchema = z.object({
  id: z.string().min(1).max(120),
  brand: z.string().max(200),
  /** The list's `category`. */
  type: z.string().max(200),
  subject: z.string().max(200).optional(),
  title: z.string().max(200).optional(),
  status: z.string().max(200),
  /** The film's next stage; null when there is none. */
  stage: z.string().max(200).nullable(),
  gates: z.array(z.object({ gate: z.enum(FILM_GATES), since: iso })).max(8),
  versions: z.array(z.object({ id: z.string().max(120), shipped: z.boolean(), url: z.string().max(300).optional() })).max(30),
  updatedAt: iso,
});
export type FilmSummary = z.infer<typeof filmSummarySchema>;

/** POST /api/machine/films */
export const filmsBodySchema = z.object({ at: iso, films: z.array(filmSummarySchema).max(FILMS_MAX) });
export type FilmsBody = z.infer<typeof filmsBodySchema>;

// ---- the talk turn's `now` note --------------------------------------------------------------------
// POST /api/machine/talk takes an optional `now`: one line of plain English from this Mac's video ledger (the open film, the
// gates waiting, how many other films are open), at most 600 bytes of UTF-8. Sent only in the Video department and only when the
// note was ready; kun cleans and caps it again and places it under "Here now".
export const NOW_MAX_BYTES = 600;

/** The optional ledger note of a talk request. */
export interface TalkNote {
  now?: string;
}
