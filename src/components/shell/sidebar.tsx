"use client";

import { cn } from "@/lib/utils";
import type { Locale } from "@/components/local/config";
import { tr } from "../chat/config";
import { copy as memoryCopy } from "../memory/config";
import { copy } from "../menu/config";
import { loadHealth, type HealthReport } from "../menu/data";
import { NavLinks, type NavLink } from "../menu/departments";
import { Tools } from "../menu/tools";
import { levelDot, levelWords, needsAttention } from "../readiness/level";
import { useEffect, useState } from "react";
import { SHELL_TOP } from "./grid";
import { isStage, itemName, MATHEMATICS_CHILDREN, STAGE, stageId, type NavNode, type ParentId } from "./nav";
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
    // A proposal has no list in the tree either: the one open on the address is the child.
    if (open && node.id === "memory" && trail.child) {
      const id = trail.child;
      kids = [{ id, label: memoryCopy.proposal, href: (l) => `/${l}/memory/?item=${encodeURIComponent(id)}` }];
    }
    // A machine has no list in the tree: the one open on the address is the child.
    if (open && node.id === "registry" && trail.child) {
      const id = trail.child;
      kids = [{ id, label: `@${id}`, href: (l) => `/${l}/registry/?item=${encodeURIComponent(id)}` }];
    }
    // A breadcrumb, not a menu: nothing under the parent until a card on its page is opened, then
    // only that card (and the step or item open under it).
    // Support is the exception: its five views stay listed while it is open (Lanes and Run now are only reachable from here).
    const listed = node.id === "support" ? kids : kids.filter((k) => k.id === trail.child);
    const children: NavLink[] | undefined = open && (trail.child || node.id === "support")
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
