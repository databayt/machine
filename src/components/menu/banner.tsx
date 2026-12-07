"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import type { Locale } from "@/components/local/config";
import { tr } from "../chat/config";
import { takeIssue } from "../tasks/actions";
import { issueKey, type BannerIssue, type Person } from "../tasks/issues";
import { openExternal } from "../web/actions";
import { copy, promptHref } from "./config";
import { stripDeptPrefix } from "./toolkit";
import { runStart } from "./data";
import { issuePrompt } from "./issue-line";
import type { SpotlightItem } from "./spotlight";

/**
 * The menu's banner: one simple card. A bordered box holds ONE sorting headline — the issue's title
 * (department prefix stripped, `repo#number` muted after it; a click fills the home chat box with a
 * prompt to fix it) — and under it the footer: Open (green) and Take, with the prev/next arrows at
 * the far end. Take assigns the issue to me and opens the chat with its prompt. Arrows are manual only:
 * there is no auto-flip timer.
 *
 * With no issues, the same box states ONE spotlight item (`rankSpotlight`'s ranking) with its
 * Start / Continue / Acknowledge pills; with neither, and an `empty` line given, it states that
 * line quietly instead of disappearing.
 */

/**
 * The leave — the sentence evaporates: the whole line lifts and goes out of focus while the
 * letters fade one after another (the stagger is what makes it read as smoke, not a dissolve).
 * The spread is a TOTAL divided across the letters, so a long line and a short one take the same
 * time to go. Opacity is faster than the blur and lands first: the headline sits in a clipped box,
 * and a blur still carrying ink at the box edge would be cut off in a straight line.
 */
const SMOKE_SPREAD_MS = 90;
const SMOKE_FADE_MS = 130;
/** The last letter starts a full spread late; the cushion keeps the swap off that exact frame. */
const SMOKE_MS = SMOKE_SPREAD_MS + SMOKE_FADE_MS + 20;

/** The entrance — every letter starts as a random one and flips until its turn, left to right. */
const REVEAL_MS_PER_CHAR = 26;
/** …but a long title is whole by this time: it has to be read, not watched. */
const REVEAL_MAX_MS = 450;
const FLIP_MS = 55;

/**
 * What the noise is made of, per locale. Latin gibberish inside an Arabic line opens a
 * left-to-right run inside a right-to-left one, and bidi then moves it around as it flips.
 */
const ARABIC_CHARSET = "ابتثجحخدذرزسشصضطظعغفقكلمنهوي";
const LATIN_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * One rendered unit: a base letter with any combining marks that belong to it. Splitting on code
 * points would tear a shadda off its letter and render it as a floating accent.
 */
const CLUSTERS = /\P{M}\p{M}*|\p{M}+/gu;

interface Piece {
  ch: string;
  bold: boolean;
}

/**
 * The sentence as a flat list of letters, each knowing whether it carries the weight. Every
 * template OPENS with an emphasised phrase, `**like this**`, with the data's `{mark}` inside it.
 * `{mark}` is substituted INSIDE each segment, after the split, so a title containing asterisks
 * cannot reopen the emphasis. Flat, because both motions run across the whole line.
 */
function toPieces(template: string | undefined, mark: string): Piece[] {
  const clusters = (s: string, bold: boolean): Piece[] =>
    (s.match(CLUSTERS) ?? []).map((ch) => ({ ch, bold }));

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

/** The card shows at most this many — the ranking's own cap. */
const MAX_VISIBLE = 4;
/** …and at most this many real issues. */
const MAX_ISSUES = 8;
/** The headline fits two lines; a longer title is cut before it is clipped mid-letter. */
const TITLE_MAX = 90;

const short = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

// The prompt a click on the issue puts in the home chat box (pure, so the tests can read it).
export { issuePrompt };

export function Banner({
  issues = [],
  items,
  lang,
  login,
  onNavigate,
  onIndexChange,
  empty,
  className,
}: {
  /** The real open issues. While there are any, the banner cycles through them. */
  issues?: BannerIssue[];
  /** What the banner states when no issue is known: the spotlight ranking. */
  items: SpotlightItem[];
  lang: Locale;
  /** The signed-in login, to tell an issue already on me. */
  login?: string;
  /** Called when a pill takes the reader off the menu (Start closes it). */
  onNavigate?: () => void;
  /** The issue on show changed (null when the banner states a spotlight item instead). */
  onIndexChange?: (issue: BannerIssue | null) => void;
  /** One quiet line for a box with nothing to state; without it the banner renders nothing then. */
  empty?: string;
  className?: string;
}) {
  const t = tr(lang === "ar");
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  /**
   * Items the reader has acknowledged. A LOCAL dismissal and nothing more: it takes the entry off
   * this card for this visit and writes nothing. The next open asks the data again.
   */
  const [dismissed, setDismissed] = useState<string[]>([]);
  // Issues I took in this visit, and who is on each now (what `gh` answered).
  const [taken, setTaken] = useState<Record<string, Person[]>>({});
  const [taking, setTaking] = useState(false);

  const slides = useMemo(() => issues.slice(0, MAX_ISSUES), [issues]);
  const live = useMemo(
    () => items.filter((x) => !dismissed.includes(x.id)).slice(0, MAX_VISIBLE),
    [items, dismissed],
  );
  const issueMode = slides.length > 0;
  const count = issueMode ? slides.length : live.length;
  // Held by key, not by place: a fresh list that puts a newer issue first must not swap the one being read.
  const [held, setHeld] = useState<string | null>(null);
  const heldAt = held ? slides.findIndex((s) => s.key === held) : -1;
  const at = heldAt >= 0 ? heldAt : index % Math.max(1, count);
  const issue = issueMode ? slides[at] : null;
  const item = issueMode ? undefined : live[index % Math.max(1, live.length)];

  const onIndex = useRef(onIndexChange);
  onIndex.current = onIndexChange;
  const issueKey = issue?.key ?? null;
  useEffect(() => {
    setHeld(issueKey);
    onIndex.current?.(issue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueKey]);

  // Keyed on the two STRINGS, not on the objects they came out of: `pieces` feeds an effect that
  // sets state, so an identity that changed every render would restart the scramble on its own
  // output and never settle.
  const template = issue ? "" : (item?.template ?? "");
  const mark = issue ? short(stripDeptPrefix(issue.title), TITLE_MAX) : (item?.mark ?? "");
  const isIssue = issueKey !== null;
  const pieces = useMemo(() => {
    const p = toPieces(template || undefined, mark);
    // An issue title is one weight; only the spotlight sentence carries emphasis.
    return isIssue ? p.map((x) => ({ ...x, bold: false })) : p;
  }, [template, mark, isIssue]);

  // No timer (Abdout, 2026-12-02): the card changes only when the arrows are pressed.
  const stepTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (stepTimer.current) clearTimeout(stepTimer.current);
  }, []);

  if (!item && !issue) {
    if (!empty) return null;
    return (
      <section className={cn("flex flex-col gap-3", className)}>
        <div className="overflow-hidden rounded-md border border-[#54aeff66] bg-background p-4">
          <p dir="auto" className="text-sm text-muted-foreground">{empty}</p>
        </div>
      </section>
    );
  }

  /**
   * The arrows: the line evaporates, then the next or previous sentence sorts itself in (the
   * headline remounts per item, so the scramble runs again). A press during a leave is ignored.
   */
  function step(delta: number) {
    if (count < 2 || stepTimer.current) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const next = ((issueMode ? at : index) + delta + count) % count;
    // What is under the card follows the press at once; only the headline takes its time.
    if (issueMode) onIndex.current?.(slides[next]);
    const go = () => {
      stepTimer.current = null;
      setIndex(next);
      setHeld(issueMode ? slides[next].key : null);
      setLeaving(false);
    };
    if (reduce) return go();
    setLeaving(true);
    stepTimer.current = setTimeout(go, SMOKE_MS);
  }
  const isAr = lang === "ar";
  // In Arabic the visual "previous" arrow points right.
  const PrevIcon = isAr ? ChevronRightIcon : ChevronLeftIcon;
  const NextIcon = isAr ? ChevronLeftIcon : ChevronRightIcon;

  async function start(id: string) {
    setBusy(true);
    try {
      await runStart(id);
      onNavigate?.();
      router.push(`/${lang}/?task=${encodeURIComponent(id)}`);
    } catch {
      setBusy(false);
    }
  }

  // The GitHub issue under a spotlight item: its task id is `databayt/<repo>#<number>`, so the card can act on the
  // issue itself (open, take) the way GitHub's own issue page does.
  const ref = issue ?? refOf(item?.taskId, item?.mark);
  const people = ref ? (taken[ref.key] ?? ("assignees" in ref ? ref.assignees : []) ?? []) : [];
  const onMe = !!ref && (ref.key in taken || (!!login && people.some((p) => p.login === login)));

  /**
   * Take = assign to me on GitHub (silently: a failure never blocks), then the chat with the issue's prompt.
   * Already on it: only the chat.
   */
  async function take(i: IssueRef) {
    if (!onMe) {
      setTaking(true);
      try {
        const now = await takeIssue(i.repo, i.number);
        setTaken((m) => ({ ...m, [i.key]: now }));
      } catch {
        // ignored on purpose
      } finally {
        setTaking(false);
      }
    }
    onNavigate?.();
    router.push(promptHref(lang, issuePrompt(i)));
  }

  /** Open on GitHub (green), then Take (or Continue once it is mine). */
  const issueButtons = (i: IssueRef) => (
    <>
      <button type="button" className={btnPrimary} onClick={() => void openExternal(i.url)}>
        {t(copy.pillOpen)}
      </button>
      <button type="button" disabled={taking} className={btn} onClick={() => void take(i)}>
        {t(onMe ? copy.continueIssue : copy.take)}
      </button>
    </>
  );

  const actions = issue ? (
    issueButtons(issue)
  ) : (
    <>
      {item!.kind === "start" && item!.taskId ? (
        <button type="button" disabled={busy} className={btnPrimary} onClick={() => void start(item!.taskId!)}>
          {t(copy.start)}
        </button>
      ) : item!.href ? (
        <Link className={btnPrimary} href={`/${lang}${item!.href}`}>
          {t(item!.kind === "continue" ? copy.continue : copy.pillOpen)}
        </Link>
      ) : null}
      {ref && issueButtons(ref)}
      <button
        type="button"
        className={btn}
        onClick={() => {
          setDismissed((d) => [...d, item!.id]);
          setIndex(0);
          setLeaving(false);
        }}
      >
        {t(copy.acknowledge)}
      </button>
    </>
  );

  return (
    <section className={cn("flex flex-col gap-3", className)}>
      <div className="overflow-hidden rounded-md border border-[#54aeff66] bg-background">
        <div dir="auto" className="p-4">
          {issue ? (
            // The headline is a link: it fills the home chat box with a prompt to fix this issue.
            <Link
              href={promptHref(lang, issuePrompt(issue))}
              onClick={() => onNavigate?.()}
              className="block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <SortingHeadline
                key={issue.key}
                pieces={pieces}
                leaving={leaving}
                locale={lang}
              />
            </Link>
          ) : (
            <SortingHeadline key={item!.id} pieces={pieces} leaving={leaving} locale={lang} />
          )}
        </div>

        {/* The footer: GitHub-style buttons, and at the far end the arrows that step by hand. */}
        <div className="flex items-center justify-between gap-3 px-4 pb-4">
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
          {count > 1 && (
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" aria-label={t(copy.prevItem)} className={arrow} onClick={() => step(-1)}>
                <PrevIcon className="size-4" strokeWidth={2} aria-hidden />
              </button>
              <button type="button" aria-label={t(copy.nextItem)} className={arrow} onClick={() => step(1)}>
                <NextIcon className="size-4" strokeWidth={2} aria-hidden />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** What the issue actions need: the banner's issue, or the one behind a spotlight item's task. */
type IssueRef = Pick<BannerIssue, "key" | "repo" | "number" | "url" | "taskId" | "title"> & { assignees?: Person[] };

/** `databayt/<repo>#<number>` → the issue it names (null for anything else). */
function refOf(taskId: string | undefined, title = ""): IssueRef | null {
  const m = taskId ? /^databayt\/([\w.-]+)#(\d+)$/.exec(taskId) : null;
  if (!m) return null;
  const number = Number(m[2]);
  return { key: issueKey(m[1], number), repo: m[1], number, url: `https://github.com/databayt/${m[1]}/issues/${number}`, taskId: taskId!, title };
}

/** GitHub's small bordered button: 32px, 6px radius, a muted fill. */
// GitHub's own buttons (Primer): a grey default with its hairline border and 1px shadow, and the green primary the
// issue page uses for its main action. Their light hexes, with Primer's dark equivalents.
const btn = cn(
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-md border px-3 text-sm font-medium leading-5 whitespace-nowrap",
  "border-[#d1d9e0] bg-[#f6f8fa] text-[#25292e] shadow-[0_1px_0_0_#1f23280a] hover:border-[#d1d9e0] hover:bg-[#eff2f5]",
  "dark:border-[#3d444d] dark:bg-[#212830] dark:text-[#f0f6fc] dark:shadow-none dark:hover:bg-[#262c36]",
  "outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-[#0969da]",
);
const btnPrimary = cn(
  btn,
  "border-[#1f883d26] bg-[#1f883d] text-white shadow-[0_1px_0_0_#1f23281a] hover:border-[#1f883d26] hover:bg-[#1c8139]",
  "dark:border-[#f0f6fc1a] dark:bg-[#238636] dark:text-white dark:hover:bg-[#29903b]",
);

/** The banner's arrows: square-ish and quiet, beside the footer buttons. */
const arrow = cn(btn, "w-8 px-0 text-[#59636e] dark:text-[#9198a1]");

/**
 * The headline, and both of its motions. Remounted per item (the caller keys it), so the scramble
 * restarts by construction rather than by resetting refs.
 *
 * Every letter is its own span. Arabic still joins across them — shaping runs over the inline run,
 * not per element — and the two properties animated here, `opacity` and `filter`, do not affect
 * it. `display: inline-block` DOES break the joining, which is why the lift is one `translate` on
 * the block and never a per-letter one.
 */
function SortingHeadline({
  pieces,
  leaving,
  locale,
  suffix,
}: {
  pieces: Piece[];
  leaving: boolean;
  locale: string;
  /** Muted text after the sentence, like GitHub's `#123` (not scrambled). */
  suffix?: string;
}) {
  const charset = locale === "en" ? LATIN_CHARSET : ARABIC_CHARSET;
  const plain = pieces.map((p) => p.ch).join("");

  // Server render and first client render are the real sentence — the noise is seeded in an
  // effect, after hydration, so `Math.random` never reaches the markup the two must agree on.
  const [revealed, setRevealed] = useState(pieces.length);
  const noise = useRef<string[]>([]);
  const [, repaint] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const pick = () =>
      charset.charAt(Math.floor(Math.random() * charset.length));
    const scramble = () => {
      noise.current = pieces.map((p) => (p.ch === " " ? " " : pick()));
    };

    scramble();
    setRevealed(0);

    const perChar = Math.min(REVEAL_MS_PER_CHAR, REVEAL_MAX_MS / Math.max(1, pieces.length));
    const start = performance.now();
    let lastFlip = start;
    let frame = 0;

    const step = (now: number) => {
      const done = Math.min(
        pieces.length,
        Math.floor((now - start) / perChar),
      );
      setRevealed(done);
      if (done >= pieces.length) return;

      if (now - lastFlip >= FLIP_MS) {
        for (let i = done; i < pieces.length; i += 1) {
          noise.current[i] = pieces[i].ch === " " ? " " : pick();
        }
        lastFlip = now;
        // `revealed` only changes every `perChar`, so on its own it would hold the paint
        // still between steps and the noise would sit frozen.
        repaint((n) => n + 1);
      }

      frame = requestAnimationFrame(step);
    };

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [pieces, charset]);

  // Divided across the sentence, so the leave takes the same time whatever the copy is.
  const stagger = SMOKE_SPREAD_MS / Math.max(1, pieces.length);

  return (
    <h2
      aria-label={plain}
      className={cn(
        "relative overflow-hidden leading-[1.35] text-balance",
        "min-h-[2.7em] text-xl font-light sm:text-2xl",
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
            {i < revealed ? piece.ch : (noise.current[i] ?? piece.ch)}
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
