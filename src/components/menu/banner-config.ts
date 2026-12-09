// menu — the banner's limits and the GitHub-style button classes it wears.
import { cn } from "@/lib/utils";

/** The card shows at most this many — the ranking's own cap. */
export const MAX_VISIBLE = 4;
/** …and at most this many real issues. */
export const MAX_ISSUES = 8;
/** The headline fits two lines; a longer title is cut before it is clipped mid-letter. */
export const TITLE_MAX = 90;

export const short = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

/** GitHub's small bordered button: 32px, 6px radius, a muted fill. */
// GitHub's own buttons (Primer): a grey default with its hairline border and 1px shadow, and the green primary the
// issue page uses for its main action. Their light hexes, with Primer's dark equivalents.
export const btn = cn(
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md border px-3 text-sm font-medium leading-5 whitespace-nowrap",
  "border-[#d1d9e0] bg-[#f6f8fa] text-[#25292e] shadow-[0_1px_0_0_#1f23280a] hover:border-[#d1d9e0] hover:bg-[#eff2f5]",
  "dark:border-[#3d444d] dark:bg-[#212830] dark:text-[#f0f6fc] dark:shadow-none dark:hover:bg-[#262c36]",
  "outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-[#0969da]",
);
export const btnPrimary = cn(
  btn,
  "border-[#1f883d26] bg-[#1f883d] text-white shadow-[0_1px_0_0_#1f23281a] hover:border-[#1f883d26] hover:bg-[#1c8139]",
  "dark:border-[#f0f6fc1a] dark:bg-[#238636] dark:text-white dark:hover:bg-[#29903b]",
);

/** The banner's arrows: square-ish and quiet, beside the footer buttons. */
export const arrow = cn(btn, "w-8 px-0 text-[#59636e] dark:text-[#9198a1]");
