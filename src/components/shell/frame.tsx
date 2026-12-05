"use client";

import { Suspense } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

import type { Locale } from "@/components/local/config";
import { SHELL_GRID } from "./grid";

// Home never draws the sidebar, so its code (and the nav tree behind it) is not in the chat's first load. The empty
// aside keeps the grid cell while it arrives (the open menu loads the same chunk in idle time).
const AppSidebar = dynamic(() => import("./sidebar").then((m) => m.AppSidebar), {
  loading: () => <aside aria-hidden className="hidden lg:block" />,
});

export { SHELL_GRID, SHELL_TOP } from "./grid";

/**
 * The page frame under the layout. Home (the chat) stays as it always was: the page alone, with the
 * mega menu as its navigation. Every other page gets the same sidebar the menu has, at the same place.
 */
export function ShellFrame({ lang, children }: { lang: Locale; children: React.ReactNode }) {
  const here = (usePathname() ?? "").replace(/\/+$/, "");
  const home = here === `/${lang}` || here === "";
  if (home) return <div className="h-full min-w-0">{children}</div>;
  return (
    <div className={`h-full lg:grid-rows-[minmax(0,1fr)] ${SHELL_GRID}`}>
      <Suspense fallback={null}>
        <AppSidebar lang={lang} />
      </Suspense>
      <div className="h-full min-w-0 overflow-hidden lg:self-stretch">{children}</div>
    </div>
  );
}
