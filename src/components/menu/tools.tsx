"use client";

import Link from "next/link";
import { BellIcon, CalendarDaysIcon, FolderGit2Icon, MailIcon, NotebookPenIcon, SquarePenIcon } from "lucide-react";

import type { Locale } from "@/components/local/config";
import { tr } from "../chat/config";
import { useMailUnread } from "../mail/unread";
import { copy, NEW_CHAT_EVENT } from "./config";
import type { HealthReport } from "./data";
import { levelShort, levelWords } from "../readiness/level";
import type { GateView } from "../readiness/types";
import { Dot } from "./ui";
import { useUnread } from "./unread";

const button =
  "relative inline-flex size-11 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-background hover:text-foreground focus-visible:bg-background focus-visible:text-foreground";

/**
 * The menu's last row on large screens (it replaces the footer line there): four outline icons —
 * New chat, Repos (the Root Finder at repos), Messages (the company mailboxes, a dot when mail is unread),
 * Calendar (the same mailboxes' calendars), Notes and Notifications. The language switch lives in Settings → General. The machine's health rides on the bell as
 * a small dot; unread messages show as a count. (Engine lives in Settings.)
 */
export function Tools({
  lang,
  inApp,
  showEngine,
  health,
  gate = null,
}: {
  lang: Locale;
  inApp: boolean;
  showEngine: boolean;
  health: HealthReport | null;
  /** The doctor's verdict; its level colours the dot (green, orange, red, or a ring while unknown). */
  gate?: GateView | null;
}): React.JSX.Element {
  const isAr = lang === "ar";
  const t = tr(isAr);
  const bad = health?.items.filter((i) => !i.ok && !i.healed) ?? [];
  // The doctor's level decides the dot once it is known; before that the health report speaks.
  const level = gate?.level ?? "unknown";
  const hKind = level !== "unknown" ? level : !health ? "ring" : bad.length ? "bad" : "solid";
  const hText = level !== "unknown" ? levelWords(gate!, isAr) : t(!health ? copy.healthUnknown : bad.length ? copy.healthBad : copy.healthOk);
  // The bell's tooltip is only the count ("2 extras missing"); before the doctor answers, the plain name.
  const bellText = level !== "unknown" ? levelShort(gate!, isAr) : "";
  const healthTitle = `${t(copy.health)}: ${hText}${bad.length ? ` — ${bad.map((i) => i.key).join(", ")}` : ""}`;
  const icon = "size-5";
  const unread = useUnread(inApp);
  const mailUnread = useMailUnread(inApp);

  return (
    <div className="flex items-center gap-1">
      <Link
        href={`/${lang}/`}
        onClick={() => window.dispatchEvent(new Event(NEW_CHAT_EVENT))}
        aria-label={t(copy.newChat)}
        title={t(copy.newChat)}
        className={button}
      >
        <SquarePenIcon className={icon} strokeWidth={1.75} aria-hidden />
      </Link>
      {inApp && (
        <Link href={`/${lang}/root/?dir=repos`} aria-label={t(copy.repos)} title={t(copy.repos)} className={button}>
          <FolderGit2Icon className={icon} strokeWidth={1.75} aria-hidden />
        </Link>
      )}
      {inApp && (
        <Link
          href={`/${lang}/notifications/`}
          aria-label={`${t(copy.notifications)}${unread ? ` (${unread})` : ""}${bellText ? `, ${bellText}` : ""}`}
          title={bellText || t(copy.notifications)}
          className={button}
        >
          <BellIcon className={icon} strokeWidth={1.75} aria-hidden />
          {unread > 0 ? (
            <span className="absolute end-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : (
            <Dot kind={hKind} className="absolute end-2 top-2" />
          )}
        </Link>
      )}
      {inApp && (
        <Link
          href={`/${lang}/messages/`}
          aria-label={`${t(copy.messages)}${mailUnread ? `, ${t(copy.unreadMail)}` : ""}`}
          title={t(copy.messages)}
          className={button}
        >
          <MailIcon className={icon} strokeWidth={1.75} aria-hidden />
          {mailUnread > 0 && <span aria-hidden className="absolute end-2 top-2 size-2 rounded-full bg-sky-500" />}
        </Link>
      )}
      {inApp && (
        <Link href={`/${lang}/calendar/`} aria-label={t(copy.calendar)} title={t(copy.calendar)} className={button}>
          <CalendarDaysIcon className={icon} strokeWidth={1.75} aria-hidden />
        </Link>
      )}
      {inApp && (
        <Link href={`/${lang}/notes/`} aria-label={t(copy.notes)} title={t(copy.notes)} className={button}>
          <NotebookPenIcon className={icon} strokeWidth={1.75} aria-hidden />
        </Link>
      )}
    </div>
  );
}
