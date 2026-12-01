"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import type { Locale } from "@/components/local/config";
import type { HealthReport } from "./data";
import { tr } from "../chat/config";
import { useInMachine } from "../shell/content";
import { SHELL_GRID, SHELL_TOP } from "../shell/grid";
import { AppSidebar } from "../shell/sidebar";
import { getProfile, type MachineProfile } from "../profile/actions";
import { copy } from "./config";
import { loadHealth } from "./data";
import { Footer } from "./footer";
import { MorphButton } from "./morph-button";
import { MenuHome } from "./home";
import { useUnread } from "./unread";

const MS = 200;
const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The machine's mega menu. A fixed two-line button morphs into an X; the full-screen dialog fades and
 * lifts in. The first column is the app's sidebar (the same component every page has); the rest is the work area: the banner, the department's workflows as a carousel, then the upcoming issues as cards. A footer strip below.
 */
export function MachineMenu({ lang }: { lang: Locale }) {
  const isAr = lang === "ar";
  const t = tr(isAr);
  const inApp = useInMachine();
  const pathname = usePathname();
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [profile, setProfile] = useState<MachineProfile | null>(null);
  const [health, setHealth] = useState<HealthReport | null>(null);

  const open = useCallback(() => {
    clearTimeout(timer.current);
    setMounted(true);
    document.documentElement.style.overflow = "hidden";
    requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)));
  }, []);
  /**
   * `home`: the X button and Esc, which return to the chat unless already there. A link click or a
   * pathname change closes without redirecting.
   */
  const atHome = (pathname ?? "").replace(/\/+$/, "") === `/${lang}` || !pathname;
  // Away from home the button is already an X (it leaves for home), and the menu is not what it closes.
  const homeRef = useRef(atHome);
  homeRef.current = atHome;
  const close = useCallback(
    (opts?: { home?: boolean }) => {
    if (opts?.home && !homeRef.current) router.push(`/${lang}/`);
    setVisible(false);
    clearTimeout(timer.current);
    const done = () => {
      setMounted(false);
      document.documentElement.style.overflow = "";
    };
    if (reduced()) done();
    else timer.current = setTimeout(done, MS);
    trigger.current?.focus();
    },
    [router, lang],
  );
  /** Not at home and the menu is shut: one click goes straight home. */
  const goHome = useCallback(() => router.push(`/${lang}/`), [router, lang]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Start the one unread listener early, so the count is known before the menu or the bell asks.
  useUnread(inApp === true);

  // The Brainstorm seats are native webviews above the page: they hide while the menu is over them.
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("kun:menu", { detail: { open: mounted } }));
  }, [mounted]);

  // Navigating closes it.
  useEffect(() => {
    if (mounted) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  // The profile once; everything else each time it opens.
  useEffect(() => {
    if (!inApp) return;
    getProfile().then(setProfile).catch(() => setProfile(null));
  }, [inApp]);

  useEffect(() => {
    if (!visible || !inApp) return;
    loadHealth().then(setHealth);
  }, [visible, inApp]);

  // Focus into the dialog on open — once, onto the dialog itself, so no item is lit.
  useEffect(() => {
    if (visible) root.current?.focus({ preventScroll: true });
  }, [visible]);

  // Esc away from home, menu shut: straight home, unless a field, a dialog or another handler has the key.
  useEffect(() => {
    if (mounted || atHome) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input,textarea,select,[contenteditable=true]") || document.querySelector("[aria-modal=true]")) return;
      goHome();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [mounted, atHome, goHome]);

  // Esc closes; Tab stays inside the dialog and the button that closes it.
  useEffect(() => {
    if (!mounted) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close({ home: true });
      if (e.key !== "Tab" || !root.current) return;
      const items = [
        trigger.current,
        ...root.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled])"),
      ].filter((x): x is HTMLElement => !!x);
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (i <= 0 ? items.length - 1 : i - 1) : i === items.length - 1 ? 0 : i + 1;
      e.preventDefault();
      items[next]?.focus();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [mounted, close]);

  const showEngine = inApp === true && (!profile || profile.access.engine);
  return (
    <>
      <MorphButton
        buttonRef={trigger}
        open={visible || !atHome}
        label={t(visible || !atHome ? copy.close : copy.open)}
        onClick={visible ? () => close({ home: true }) : atHome ? open : goHome}
      />
      {mounted && (
        <div
          ref={root}
          role="dialog"
          aria-modal="true"
          aria-label={t(copy.title)}
          dir={isAr ? "rtl" : "ltr"}
          tabIndex={-1}
          onClick={(e) => {
            const a = (e.target as HTMLElement).closest("a");
            if (a && a.target !== "_blank") close();
          }}
          className={cn(
            "fixed inset-0 z-50 flex h-dvh outline-none flex-col overflow-y-auto overscroll-contain bg-muted text-foreground transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
            visible ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
          )}
        >
          <nav
            aria-label={t(copy.title)}
            className={cn(
              "flex w-full flex-1 flex-col justify-center gap-8 ps-[26px] pe-6 pb-4 pt-[max(4.5rem,calc(env(safe-area-inset-top)+3.75rem))] lg:pe-16",
              SHELL_GRID,
              // Top-aligned at the shared offset, like every page; the sidebar starts level with the
              // work area's first line.
              "lg:items-start lg:pb-32",
              SHELL_TOP,
            )}
          >
            <AppSidebar lang={lang} current="issues" className="lg:self-auto lg:pt-0" />
            <MenuHome lang={lang} active={visible} onNavigate={() => close()} />
          </nav>
          <Footer lang={lang} inApp={inApp === true} showEngine={showEngine} health={health} />
        </div>
      )}
    </>
  );
}
