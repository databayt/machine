"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import type { Locale } from "@/components/local/config";
import { tr } from "../chat/config";
import { takeIssue } from "../tasks/actions";
import { Label } from "../tasks/issue-parts";
import { paintedLabels, type BannerIssue, type Person } from "../tasks/issues";
import { openExternal } from "../brainstorm/actions";
import { handOffClick, handOffHome } from "../chat/handoff";
import { copy, promptHref } from "./config";
import { stripDeptPrefix } from "./toolkit";
import { runStart } from "./data";
import { issuePrompt } from "./issue-line";
import type { SpotlightItem } from "./spotlight";
import { refOf, type IssueRef } from "./banner-issue";
import { arrow, btn, btnPrimary, MAX_ISSUES, MAX_VISIBLE, short, TITLE_MAX } from "./banner-config";
import { SMOKE_MS, SortingHeadline, toPieces } from "./banner-headline";

/**
 * The menu's banner: one simple card. A bordered box holds ONE sorting headline — the issue's title
 * (department prefix stripped, `repo#number` muted after it; a click fills the home chat box with a
 * prompt to fix it) — right under it the issue's labels in GitHub's own colours, then the footer: Open (green) and Take, with the prev/next arrows at
 * the far end. Take assigns the issue to me and opens the chat with its prompt. Arrows are manual only:
 * there is no auto-flip timer.
 *
 * With no issues, the same box states ONE spotlight item (`rankSpotlight`'s ranking) with its
 * Start / Continue / Acknowledge pills; with neither, and an `empty` line given, it states that
 * line quietly instead of disappearing.
 */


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
    handOffHome(router, lang, issuePrompt(i));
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
        {/* The height of a two-line title and one row of labels is kept, so the arrows stay put from issue to issue. */}
        <div dir="auto" className={cn("p-4", issue && "min-h-[7.5rem]")}>
          {issue ? (
            // The headline is a link: a click hands the chat the finished request to fix this issue (it starts); the address only fills the box.
            <Link
              href={promptHref(lang, issuePrompt(issue))}
              onClick={(e) => {
                onNavigate?.()
                handOffClick(router, lang, issuePrompt(issue))(e)
              }}
              className="block rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <SortingHeadline
                key={issue.key}
                pieces={pieces}
                leaving={leaving}
                locale={lang}
                hug
              />
            </Link>
          ) : (
            <SortingHeadline key={item!.id} pieces={pieces} leaving={leaving} locale={lang} />
          )}
          {issue && issue.labels.length > 0 && (
            <ul dir={isAr ? "rtl" : "ltr"} aria-label={t(copy.labels)} className="mt-2 flex flex-wrap gap-1">
              {paintedLabels(issue).map((l) => (
                <li key={l.name} className="flex max-w-full"><Label label={l} /></li>
              ))}
            </ul>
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
