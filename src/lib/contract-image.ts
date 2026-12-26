// The contract, part: a picture from kun. contract.ts re-exports every name, so `@/lib/contract` is unchanged.
import { z } from "zod";

// POST /api/machine/image: a prompt in, one picture out. The key, the model and the cap are the server's
// (D-20261226-openrouter-image-cap). The app's own timeout (network/picture.rs) is longer than the server's.
// A request may also ask for no ground (`background`) and carry pictures to follow (`refs`). Both are optional:
// a client that sends only a prompt and a ratio is served as before. The app sends neither yet.

export const IMAGE_PROMPT_MAX = 8000;
export const IMAGE_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"] as const;
export type ImageRatio = (typeof IMAGE_RATIOS)[number];
/** Reference pictures one request may carry. The model takes 16; three keep a request and its hold small. */
export const IMAGE_REFS_MAX = 3;
/** One reference, in base64 characters: about 2.2 MB of picture. */
export const IMAGE_REF_B64_MAX = 3_000_000;

export const imageRequestSchema = z.object({
  prompt: z
    .string()
    .min(1)
    .max(IMAGE_PROMPT_MAX)
    .refine((t) => t.trim().length > 0),
  ratio: z.enum(IMAGE_RATIOS).optional(),
  /** The picture comes back as a PNG with no ground behind the figure. Left out, the model draws a ground. */
  background: z.literal("transparent").optional(),
  /**
   * Pictures the new one should follow: a character's sheet, an earlier drawing. Each is the file's own bytes in
   * base64 (PNG, JPEG or WebP), never a link: the server fetches nothing on a caller's word.
   */
  refs: z
    .array(
      z
        .string()
        .min(1)
        .max(IMAGE_REF_B64_MAX)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    )
    .min(1)
    .max(IMAGE_REFS_MAX)
    .optional(),
});
export type ImageRequest = z.infer<typeof imageRequestSchema>;

export type ImageMediaType = "image/png" | "image/jpeg" | "image/webp";

/** 200. */
export interface ImageResponse {
  ok: true;
  b64: string;
  mediaType: ImageMediaType;
  model: string;
  /** Card fee included: what this picture counted against the month. */
  costMicroUsd: number;
  /** How many reference pictures the server sent on. Absent when none were: a server that does not know `refs` drops them silently. */
  refs?: number;
  /** The server asked for no ground. Absent otherwise, and from a server that does not know `background`. */
  transparent?: true;
}

/** bad_request 400 · cap 429 (month spent) · daily 429 (person's limit) · refused 422 · unavailable 503 · failed 502. */
export type ImageError = "bad_request" | "cap" | "daily" | "refused" | "unavailable" | "failed";
export interface ImageFailure {
  error: ImageError;
}
