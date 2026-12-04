"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, MoreHorizontalIcon } from "lucide-react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Locale } from "@/components/local/config";
import { tr } from "../chat/config";
import { Markdown } from "../files/markdown";
import { assignIssue, issueAssignees, replyIssue, takeIssue } from "../tasks/actions";
import { issueKey, type BannerIssue, type Person } from "../tasks/issues";
import { openExternal } from "../web/actions";
import { copy, promptHref } from "./config";
import { stripDeptPrefix, stripToolkit } from "./toolkit";
import { runStart } from "./data";
import type { SpotlightItem } from "./spotlight";

/**
 * The menu's banner: it mirrors the opening comment of a GitHub issue page. The issue title sits
 * above in a large heading (with `repo#number` muted after it, like "Title #123"), then the card —
 * a 6px-radius box whose light-blue header carries the author, "opened 2d ago", the association
 * pill and a `⋯` menu; whose body is the issue's markdown; and whose footer holds the actions
 * (Open, Take, Reply) with the prev/next arrows at the far end. Labels and assignees sit in a quiet
 * row above the footer. Arrows are manual only: there is no auto-flip timer.
 *
 * The body scrolls inside a capped height so flipping between issues does not jump the page. The
 * blue header uses GitHub's own light hexes with a translucent dark equivalent; everything else is
 * theme tokens, so it works in light and dark.
 *
 * With no issues, the same card states ONE spotlight item (`rankSpotlight`'s ranking) with its
 * Start / Continue / Acknowledge pills and no author.
 */

/**
 * The leave — the sentence evaporates: the whole line lifts and goes out of focus while the
 * letters fade one after another (the stagger is what makes it read as smoke, not a dissolve).
 * The spread is a TOTAL divided across the letters, so a long line and a short one take the same
 * time to go. Opacity is faster than the blur and lands first: the headline sits in a clipped box,
 * and a blur still carrying ink at the box edge would be cut off in a straight line.
 */
const SMOKE_SPREAD_MS = 300;
const SMOKE_FADE_MS = 340;
/** The last letter starts a full spread late; the cushion keeps the swap off that exact frame. */
const SMOKE_MS = SMOKE_SPREAD_MS + SMOKE_FADE_MS + 60;

/** The entrance — every letter starts as a random one and flips until its turn, left to right. */
const REVEAL_MS_PER_CHAR = 26;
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
const LABELS_SHOWN = 3;
const AVATARS_SHOWN = 4;

const short = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};

/** The prompt a click on the issue puts in the home chat box. */
export const issuePrompt = (i: Pick<BannerIssue, "repo" | "number" | "title">) =>
  `Fix databayt/${i.repo}#${i.number}: ${short(i.title, 160)}`;

export function Banner({
  issues = [],
  items,
  lang,
  login,
  onNavigate,
  onIndexChange,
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
  // Who is on an issue after I assigned it to a teammate (not me: `taken` is only my own takes).
  const [assigned, setAssigned] = useState<Record<string, Person[]>>({});
  // The repo's assignable people, read once per repo when the Assign menu first opens.
  const [team, setTeam] = useState<Record<string, Person[] | "loading">>({});
  const [taking, setTaking] = useState(false);
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);

  const slides = useMemo(() => issues.slice(0, MAX_ISSUES), [issues]);
  const live = useMemo(
    () => items.filter((x) => !dismissed.includes(x.id)).slice(0, MAX_VISIBLE),
    [items, dismissed],
  );
  const issueMode = slides.length > 0;
  const count = issueMode ? slides.length : live.length;
  const issue = issueMode ? slides[index % slides.length] : null;
  const item = issueMode ? undefined : live[index % Math.max(1, live.length)];

  const onIndex = useRef(onIndexChange);
  onIndex.current = onIndexChange;
  const issueKey = issue?.key ?? null;
  useEffect(() => {
    onIndex.current?.(issue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issueKey]);
  // A new issue starts with a clean reply box and no leftover note.
  useEffect(() => {
    setReplyOpen(false);
    setReplyText("");
    setNote(null);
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

  if (!item && !issue) return null;

  /**
   * The arrows: the line evaporates, then the next or previous sentence sorts itself in (the
   * headline remounts per item, so the scramble runs again). A press during a leave is ignored.
   */
  function step(delta: number) {
    if (count < 2 || stepTimer.current) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const go = () => {
      stepTimer.current = null;
      setIndex((i) => (i + delta + count) % count);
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
  // issue itself (open, take, assign, reply) the way GitHub's own issue page does.
  const ref = issue ?? refOf(item?.taskId);
  const people = ref ? (taken[ref.key] ?? assigned[ref.key] ?? ("assignees" in ref ? ref.assignees : [])) : [];
  const onMe = !!ref && (ref.key in taken || (!!login && people.some((p) => p.login === login)));

  /** Assigns the issue to me on GitHub; kun's own claim follows when kun knows the issue. */
  async function take(i: IssueRef) {
    setTaking(true);
    setNote(null);
    try {
      const now = await takeIssue(i.repo, i.number);
      setTaken((m) => ({ ...m, [i.key]: now }));
      if (i.taskId) await runStart(i.taskId).catch(() => {});
    } catch {
      setNote({ kind: "bad", text: t(copy.issueFailed) });
    } finally {
      setTaking(false);
    }
  }

  async function send(i: IssueRef) {
    const body = replyText.trim();
    if (!body) return;
    setSending(true);
    setNote(null);
    try {
      await replyIssue(i.repo, i.number, body);
      setReplyText("");
      setReplyOpen(false);
      setNote({ kind: "ok", text: t(copy.replySent) });
    } catch {
      setNote({ kind: "bad", text: t(copy.issueFailed) });
    } finally {
      setSending(false);
    }
  }

  async function loadTeam(repo: string) {
    if (team[repo]) return;
    setTeam((m) => ({ ...m, [repo]: "loading" }));
    const list = await issueAssignees(repo).catch(() => [] as Person[]);
    setTeam((m) => ({ ...m, [repo]: list }));
  }

  async function assignTo(i: IssueRef, who: string) {
    setTaking(true);
    setNote(null);
    try {
      const now = await assignIssue(i.repo, i.number, who);
      setAssigned((m) => ({ ...m, [i.key]: now }));
      setNote({ kind: "ok", text: `${t(copy.assignedTo)} ${who}` });
    } catch {
      setNote({ kind: "bad", text: t(copy.issueFailed) });
    } finally {
      setTaking(false);
    }
  }

  /** GitHub's issue actions, for the banner's issue and a spotlight item's alike: open, take, assign, reply. */
  const issueButtons = (i: IssueRef) => {
    const list = team[i.repo];
    return (
      <>
        <button type="button" className={btn} onClick={() => void openExternal(i.url)}>
          {t(copy.openIssue)}
        </button>
        <button type="button" disabled={taking || onMe} className={btn} onClick={() => void take(i)}>
          {t(onMe ? copy.onIt : copy.take)}
        </button>
        <DropdownMenu dir={isAr ? "rtl" : "ltr"} onOpenChange={(o) => o && void loadTeam(i.repo)}>
          <DropdownMenuTrigger asChild>
            <button type="button" disabled={taking} className={btn}>
              {t(copy.assign)}
              <ChevronDownIcon className="size-3.5 opacity-70" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="z-[120] max-h-72 min-w-48 overflow-y-auto">
            {list === "loading" || list === undefined ? (
              <DropdownMenuItem disabled>{t(copy.loadingTeam)}</DropdownMenuItem>
            ) : list.length === 0 ? (
              <DropdownMenuItem disabled>{t(copy.noTeam)}</DropdownMenuItem>
            ) : (
              list.map((p) => (
                <DropdownMenuItem key={p.login} onSelect={() => void assignTo(i, p.login)} className="gap-2">
                  <img src={p.avatar} alt="" width={20} height={20} draggable={false} className="size-5 rounded-full bg-muted object-cover" />
                  <span dir="ltr" className="truncate">{p.login}</span>
                  {people.some((x) => x.login === p.login) && <CheckIcon className="ms-auto size-3.5" aria-hidden />}
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" aria-expanded={replyOpen} className={btn} onClick={() => setReplyOpen((o) => !o)}>
          {t(copy.reply)}
        </button>
      </>
    );
  };

  const assoc = issue ? copy.assoc[issue.authorAssociation] : undefined;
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
      {issue && (
        // The title is a link: it fills the home chat box with a prompt to fix this issue.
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
            suffix={`${issue.repo}#${issue.number}`}
            title
          />
        </Link>
      )}

      <div className="overflow-hidden rounded-md border border-[#54aeff66] bg-background">
        {issue && (
          <div className="flex items-center gap-2 border-b border-[#54aeff66] bg-[#ddf4ff] px-4 py-2 text-sm dark:bg-[#0c2d6b]/40">
            {issue.author ? (
              <>
                {/* GitHub's own avatar file, as the issue page shows it. */}
                <img
                  src={issue.author.avatar}
                  alt={issue.author.login}
                  width={28}
                  height={28}
                  draggable={false}
                  className="size-7 shrink-0 rounded-full bg-muted object-cover"
                />
                <span className="truncate font-semibold">{issue.author.login}</span>
              </>
            ) : null}
            <span className="truncate text-muted-foreground">
              {t(copy.openedAgo)} {ago(issue.createdAt, lang)}
            </span>
            <div className="ms-auto flex shrink-0 items-center gap-2">
              {assoc && (
                <span className="rounded-full border border-foreground/20 px-2 py-0.5 text-xs text-muted-foreground">
                  {t(assoc)}
                </span>
              )}
              <DropdownMenu dir={isAr ? "rtl" : "ltr"}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={t(copy.more)}
                    title={t(copy.more)}
                    className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <MoreHorizontalIcon className="size-4" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="z-[120]">
                  <DropdownMenuItem onSelect={() => void openExternal(issue.url)}>{t(copy.openIssue)}</DropdownMenuItem>
                  <DropdownMenuItem disabled={taking || onMe} onSelect={() => void take(issue)}>
                    {t(onMe ? copy.onIt : copy.take)}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setReplyOpen((o) => !o)}>{t(copy.reply)}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        )}

        {/* The body: markdown, capped so flipping between issues does not jump the page. */}
        <div dir="auto" className="max-h-72 overflow-y-auto p-4">
          {issue ? (
            stripToolkit(issue.body) ? (
              <Markdown source={stripToolkit(issue.body)} />
            ) : (
              <p className="text-sm text-muted-foreground italic">{t(copy.noDescription)}</p>
            )
          ) : (
            <SortingHeadline key={item!.id} pieces={pieces} leaving={leaving} locale={lang} />
          )}
        </div>

        {issue && (issue.labels.length > 0 || people.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-3">
            <ul className="flex flex-wrap items-center gap-1.5" aria-label={t(copy.labels)}>
              {issue.labels.slice(0, LABELS_SHOWN).map((l) => (
                <li
                  key={l}
                  dir="auto"
                  className="rounded-full border border-foreground/20 px-2 py-0.5 text-xs font-medium"
                >
                  {l}
                </li>
              ))}
            </ul>
            {people.length > 0 && (
              <ul className="flex items-center" aria-label={t(copy.assignees)}>
                {people.slice(0, AVATARS_SHOWN).map((p) => (
                  <li key={p.login} className="-ms-2 first:ms-0">
                    <img
                      src={p.avatar}
                      alt={p.login}
                      title={p.login}
                      width={24}
                      height={24}
                      draggable={false}
                      className="size-6 rounded-full bg-muted object-cover ring-2 ring-background"
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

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

        {replyOpen && ref && (
          <div className="flex flex-col gap-2 border-t bg-muted/30 p-3">
            <textarea
              autoFocus
              dir="auto"
              rows={3}
              value={replyText}
              maxLength={4000}
              disabled={sending}
              placeholder={t(copy.replyPlaceholder)}
              aria-label={t(copy.reply)}
              onChange={(e) => setReplyText(e.target.value)}
              onKeyDown={(e) => {
                // Esc closes this box, not the menu behind it.
                if (e.key === "Escape") {
                  e.stopPropagation();
                  setReplyOpen(false);
                } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void send(ref);
                }
              }}
              className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
            />
            <div className="flex items-center justify-end gap-2">
              <button type="button" className={btn} onClick={() => setReplyOpen(false)}>
                {t(copy.cancel)}
              </button>
              <button
                type="button"
                disabled={sending || !replyText.trim()}
                className={cn(btn, "border-transparent bg-primary text-primary-foreground hover:bg-primary/90")}
                onClick={() => void send(ref)}
              >
                {t(copy.send)}
              </button>
            </div>
          </div>
        )}

        {note && (
          <p
            role={note.kind === "bad" ? "alert" : "status"}
            className="border-t px-4 py-2 text-sm font-medium"
          >
            {note.text}
          </p>
        )}
      </div>
    </section>
  );
}

/** What the issue actions need: the banner's issue, or the one behind a spotlight item's task. */
type IssueRef = Pick<BannerIssue, "key" | "repo" | "number" | "url" | "taskId"> & { assignees?: Person[] };

/** `databayt/<repo>#<number>` → the issue it names (null for anything else). */
function refOf(taskId: string | undefined): IssueRef | null {
  const m = taskId ? /^databayt\/([\w.-]+)#(\d+)$/.exec(taskId) : null;
  if (!m) return null;
  const number = Number(m[2]);
  return { key: issueKey(m[1], number), repo: m[1], number, url: `https://github.com/databayt/${m[1]}/issues/${number}`, taskId: taskId! };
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

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3600],
  ["minute", 60],
];

/** "2d ago" / "قبل يومين": the relative time since an ISO date, in the locale. */
function ago(iso: string, lang: string): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const secs = Math.round((then - Date.now()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto", style: "narrow" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(secs) >= size) return rtf.format(Math.trunc(secs / size), unit);
  }
  return rtf.format(0, "second");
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
function SortingHeadline({
  pieces,
  leaving,
  locale,
  suffix,
  title,
}: {
  pieces: Piece[];
  leaving: boolean;
  locale: string;
  /** Muted text after the sentence, like GitHub's `#123` (not scrambled). */
  suffix?: string;
  /** The issue title above the card: heading size and weight instead of the light spotlight line. */
  title?: boolean;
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

    const start = performance.now();
    let lastFlip = start;
    let frame = 0;

    const step = (now: number) => {
      const done = Math.min(
        pieces.length,
        Math.floor((now - start) / REVEAL_MS_PER_CHAR),
      );
      setRevealed(done);
      if (done >= pieces.length) return;

      if (now - lastFlip >= FLIP_MS) {
        for (let i = done; i < pieces.length; i += 1) {
          noise.current[i] = pieces[i].ch === " " ? " " : pick();
        }
        lastFlip = now;
        // `revealed` only changes every REVEAL_MS_PER_CHAR, so on its own it would hold the paint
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
        title
          ? "h-[2.7em] text-2xl font-semibold"
          : "min-h-[2.7em] text-xl font-light sm:text-2xl",
        // `translate`, not `transform` — Tailwind v4 sets the standalone CSS property, so a
        // transition list naming `transform` animates the blur and snaps the lift.
        "transition-[filter,translate] duration-500 ease-out motion-reduce:transition-none",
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
