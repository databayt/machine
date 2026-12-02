"use client";

import { cn } from "@/lib/utils";
import type { Locale } from "@/components/local/config";
import { tr } from "../chat/config";
import { copy } from "../menu/config";
import { loadHealth, type HealthReport } from "../menu/data";
import { NavLinks, type NavLink } from "../menu/departments";
import { Tools } from "../menu/tools";
import { levelDot, levelWords, needsAttention } from "../readiness/level";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { defaultBox } from "../calendar/pure";
import { useDepartment } from "../menu/use-department";
import { useMailFolders } from "../mail/use-folders";
import { noteLabel, notesHref } from "../notes/pure";
import { useNotes } from "../notes/use-notes";
import { addressOfBox, boxOf, defaultMailbox, folderLabel } from "../mail/pure";
import { SHELL_TOP } from "./grid";
import { CALENDAR_BOXES, CALENDAR_VIEWS, calendarHref, isStage, itemName, MATHEMATICS_CHILDREN, messagesHref, MESSAGES_BOXES, STAGE, stageId, type NavNode, type ParentId } from "./nav";
import { useNav } from "./use-nav";

/**
 * The one sidebar of the app, in the menu's item style: six parents (Sessions, Plugins, Root,
 * Registry, Setup, Settings), then Docs and Mathematics, then the tools row. It is the breadcrumb: under the active
 * parent it lists only the path taken (the card opened on its page, then the step or item under it),
 * nothing before a card is opened; every line above the deepest is a link back up. One white mark, on the deepest listed
 * line. The mega menu's first column renders this same component on the same shell grid. It reads the
 * address (`useSearchParams`), so it needs a `<Suspense>` above it. Large screens only; below `lg` the
 * menu's footer carries the seven parents.
 */
export function AppSidebar({
  lang,
  current,
  className,
}: {
  lang: Locale;
  /** A parent to show as the current place instead of the address (the mega menu shows Issues). */
  current?: ParentId;
  className?: string;
}): React.JSX.Element {
  const isAr = lang === "ar";
  const t = tr(isAr);
  const nav = useNav(lang);
  const { inApp, engine, view, tree } = nav;
  const trail = current ? { parent: current, child: null, leaf: null } : nav.trail;
  const [health, setHealth] = useState<HealthReport | null>(null);
  const params = useSearchParams();
  const { dept } = useDepartment();
  // Messages' folders are the server's, loaded for the open mailbox (the department's own when the address names none).
  const mailOpen = trail.parent === "messages";
  const mailBox = trail.child ?? boxOf(defaultMailbox(dept));
  const mailFolders = useMailFolders(mailOpen && inApp ? addressOfBox(mailBox) : null);

  // Notes: the notes themselves are the level under it while it is open (the open one marked).
  const notesOpen = trail.parent === "notes";
  const { notes } = useNotes(notesOpen && inApp === true);

  useEffect(() => {
    if (inApp) loadHealth().then(setHealth);
  }, [inApp]);

  const text = (n: NavNode) => (typeof n.label === "string" ? n.label : t(n.label));

  /** The line under the active child, naming the open step or item. */
  const leafLink = (parent: NavNode, child: NavNode): NavLink | null => {
    const leaf = trail.leaf;
    if (!leaf) return null;
    let label: string;
    let href: string;
    if (parent.id === "settings" && isStage(child.id)) {
      const step = view?.steps.find((s) => s.id === leaf);
      label =
        child.id === `${STAGE}repos` && leaf === "all"
          ? t(copy.allRepositories)
          : child.id === `${STAGE}agents` && leaf === "default"
            ? t(copy.defaultAgent)
            : (step && (isAr ? step.title.ar : step.title.en)) || leaf;
      href = `${child.href(lang)}&step=${encodeURIComponent(leaf)}`;
    } else if (parent.id === "root") {
      // The open `.claude` folder (an item under it keeps the folder line).
      label = leaf;
      href = `/${lang}/root/?dir=${encodeURIComponent(leaf)}`;
    } else {
      label = itemName(leaf);
      href = `${child.href(lang)}&item=${encodeURIComponent(leaf)}`;
    }
    return { href, label, active: true, mark: true, current: true, ltr: parent.id === "root" || parent.id === "support" };
  };

  const parents: NavLink[] = tree.map((node) => {
    const open = trail.parent === node.id;
    let kids = node.children ?? [];
    // An open stage the catalog does not list (yet) still shows, by its id.
    if (open && node.id === "settings" && isStage(trail.child) && !kids.some((k) => k.id === trail.child)) {
      const id = trail.child;
      kids = [...kids, { id, label: stageId(id), href: (l) => `/${l}/setup/?stage=${encodeURIComponent(stageId(id))}` }];
    }
    // A seat kun does not list (yet) still shows, by its id.
    if (open && node.id === "terminal" && trail.child && !kids.some((k) => k.id === trail.child)) {
      const id = trail.child;
      kids = [...kids, { id, label: id, href: (l) => `/${l}/brainstorm/?item=${encodeURIComponent(id)}` }];
    }
    // A machine has no list in the tree: the one open on the address is the child.
    if (open && node.id === "registry" && trail.child) {
      const id = trail.child;
      kids = [{ id, label: `@${id}`, href: (l) => `/${l}/registry/?item=${encodeURIComponent(id)}` }];
    }
    // A breadcrumb, not a menu: nothing under the parent until a card on its page is opened, then
    // only that card (and the step or item open under it).
    // Support and Sales are the exception: their views stay listed while they are open (Lanes and Run now are only reachable from here).
    const listsAll = node.id === "support" || node.id === "sales";
    const listed = listsAll ? kids : kids.filter((k) => k.id === trail.child);
    const children: NavLink[] | undefined = open && (trail.child || listsAll)
      ? listed.map((k) => {
          const on = trail.child === k.id;
          const leaf = on ? leafLink(node, k) : null;
          return {
            href: k.href(lang),
            label: text(k),
            ltr: node.id === "root" || node.id === "plugins" || node.id === "registry" || node.id === "terminal",
            active: on,
            mark: on && !leaf,
            current: on && !leaf,
            children: leaf ? [leaf] : undefined,
          };
        })
      : undefined;
    const here = open && !trail.child;
    return {
      href: node.href(lang),
      label: text(node),
      active: open,
      mark: here,
      current: here,
      ltr: node.id === "root",
      // The doctor is orange or red: the Setup link carries a dot in that colour (none when green or unknown).
      alert: node.id === "settings" && view?.gate && needsAttention(view.gate.level) ? levelWords(view.gate, isAr) : undefined,
      alertClass: node.id === "settings" && view?.gate && needsAttention(view.gate.level) ? levelDot[view.gate.level] : undefined,
      children,
    };
  });

  // Mathematics is a page, not a tree node: while it is open its children (Points) are listed under it.
  const mathOpen = trail.parent === "mathematics";
  const mathKids: NavLink[] | undefined = mathOpen
    ? MATHEMATICS_CHILDREN.map((k) => {
        const on = trail.child === k.id;
        return { href: k.href(lang), label: text(k), active: on, mark: on, current: on };
      })
    : undefined;
  // Messages and Calendar are pages on the tools row: while one is open its levels are listed under it.
  const mailLink: NavLink[] = mailOpen
    ? [
        {
          href: `/${lang}/messages/`,
          label: t(copy.messages),
          active: true,
          children: MESSAGES_BOXES.map((b) => {
            const on = b.id === mailBox;
            const open = trail.leaf && mailFolders?.some((f) => f.name === trail.leaf) ? trail.leaf : "INBOX";
            return {
              href: b.href(lang),
              label: text(b),
              active: on,
              children:
                on && mailFolders
                  ? mailFolders.map((f) => ({
                      href: messagesHref(lang, b.id, f.name),
                      label: folderLabel(f, lang),
                      active: f.name === open,
                      mark: f.name === open,
                      current: f.name === open,
                    }))
                  : undefined,
            };
          }),
        },
      ]
    : [];
  // The day rides along when the view or the mailbox changes; no view in the address is the week, no mailbox the department's.
  const calOpen = trail.parent === "calendar";
  const calView = trail.child ?? "week";
  const calBox = trail.leaf ?? defaultBox(dept);
  const calDay = params.get("d") ?? undefined;
  const calLink: NavLink[] = calOpen
    ? [
        {
          href: `/${lang}/calendar/`,
          label: t(copy.calendar),
          active: true,
          children: CALENDAR_VIEWS.map((v) => {
            const on = v.id === calView;
            return {
              href: calendarHref(lang, { view: v.id, day: calDay, box: calBox }),
              label: text(v),
              active: on,
              children: on
                ? CALENDAR_BOXES.map((b) => ({
                    href: calendarHref(lang, { view: v.id, day: calDay, box: b.id }),
                    label: text(b),
                    active: b.id === calBox,
                    mark: b.id === calBox,
                    current: b.id === calBox,
                  }))
                : undefined,
            };
          }),
        },
      ]
    : [];
  const notesLink: NavLink[] = notesOpen
    ? [
        {
          href: notesHref(lang),
          label: t(copy.notes),
          active: true,
          mark: !trail.child,
          current: !trail.child,
          children: notes?.map((n) => {
            const on = trail.child === n.path;
            return { href: notesHref(lang, n.path), label: noteLabel(n, lang), active: on, mark: on, current: on };
          }),
        },
      ]
    : [];
  const more: NavLink[] = [
    { href: `/${lang}/help/`, label: t(copy.help), mark: trail.parent === "help", current: trail.parent === "help" },
    {
      href: `/${lang}/mathematics/`,
      label: t(copy.mathematics),
      active: mathOpen,
      mark: mathOpen && !trail.child,
      current: mathOpen && !trail.child,
      children: mathKids,
    },
    ...mailLink,
    ...calLink,
    ...notesLink,
  ];
  const showEngine = inApp === true && engine;

  return (
    <aside className={cn("hidden min-h-0 min-w-0 overflow-y-auto overscroll-contain lg:block lg:-ms-3 lg:self-stretch lg:ps-3", SHELL_TOP, className)}>
      <nav aria-label={t(copy.title)} className="lg:w-36">
        <NavLinks links={parents} />
        <hr className="my-4 border-foreground/10" />
        <NavLinks links={more} />
        <hr className="my-4 border-foreground/10" />
        <Tools lang={lang} inApp={inApp === true} showEngine={showEngine} health={health} gate={view?.gate ?? null} />
      </nav>
    </aside>
  );
}
