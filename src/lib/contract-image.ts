// The contract, part: a picture from kun. contract.ts re-exports every name, so `@/lib/contract` is unchanged.
import { z } from "zod";

// POST /api/machine/image: a prompt in, one picture out. The key, the model and the cap are the server's
// (D-20261226-openrouter-image-cap). The app's own timeout (network/picture.rs) is longer than the server's.

export const IMAGE_PROMPT_MAX = 8000;
export const IMAGE_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"] as const;
export type ImageRatio = (typeof IMAGE_RATIOS)[number];

export const imageRequestSchema = z.object({
  prompt: z
    .string()
    .min(1)
    .max(IMAGE_PROMPT_MAX)
    .refine((t) => t.trim().length > 0),
  ratio: z.enum(IMAGE_RATIOS).optional(),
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
}

/** bad_request 400 · cap 429 (month spent) · daily 429 (person's limit) · refused 422 · unavailable 503 · failed 502. */
export type ImageError = "bad_request" | "cap" | "daily" | "refused" | "unavailable" | "failed";
export interface ImageFailure {
  error: ImageError;
}
