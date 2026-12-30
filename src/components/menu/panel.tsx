"use client";

// The open mega menu's body: the app's sidebar, the work area (banner, workflows, issues) and the footer strip.
// Split from the trigger (content.tsx) so none of it is in the chat's first load.
import type { Locale } from "@/components/local/config";
import { cn } from "@/lib/utils";
import { tr } from "../chat/config";
import { SHELL_GRID, SHELL_TOP } from "../shell/grid";
import { AppSidebar } from "../shell/sidebar";
import { useOwnSpace } from "../space/actions";
import { SpaceHome } from "../space/home";
import type { HealthReport } from "./data";
import { copy } from "./config";
import { Footer } from "./footer";
import { MenuHome } from "./home";

export function MenuPanel({
  lang,
  visible,
  inApp,
  showEngine,
  health,
  onNavigate,
}: {
  lang: Locale;
  visible: boolean;
  inApp: boolean;
  showEngine: boolean;
  health: HealthReport | null;
  onNavigate: () => void;
}) {
  const t = tr(lang === "ar");
  const own = useOwnSpace();
  return (
    <>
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
        <AppSidebar lang={lang} current={own ? undefined : "issues"} className="lg:self-auto lg:pt-0" />
        {own === null ? <div /> : own ? <SpaceHome lang={lang} active={visible} onNavigate={onNavigate} /> : <MenuHome lang={lang} active={visible} onNavigate={onNavigate} />}
      </nav>
      <Footer lang={lang} inApp={inApp} showEngine={showEngine} health={health} />
    </>
  );
}
