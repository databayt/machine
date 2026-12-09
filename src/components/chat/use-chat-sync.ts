"use client";

// chat — what follows Settings: the language, the department's pack, and whether Split into steps may be offered
import { packInfo } from "../pack/actions";
import { storedLang, swapLocale } from "../shell/lang";
import { useEffect } from "react";
import type { Bag1 } from "./chat-bag";

export function useChatSync(s: Bag1) {
  const { lang, router, inApp, ctx, setPack, firstDept, setSplitOk } = s;
  // The language chosen in Settings opens the app next time: a stored one that differs from the URL wins.
  useEffect(() => {
    const stored = storedLang();
    if (stored && stored !== lang)
      router.replace(
        swapLocale(window.location.pathname, window.location.search, stored),
      );
  }, [lang, router]);

  // The department's pack follows Settings live (the menu, chat and sidebar share one department).
  useEffect(() => {
    if (!inApp || !ctx.dept) return;
    void packInfo(ctx.dept).then(setPack).catch(() => setPack(null));
  }, [inApp, ctx.dept]);
  // Split into steps opens issues, mostly public: offered only when the department the chat really ran in keeps `own` data.
  useEffect(() => {
    if (!firstDept) return setSplitOk(false);
    let live = true;
    void packInfo(firstDept)
      .then((p) => live && setSplitOk(p?.data === "own"))
      .catch(() => live && setSplitOk(false));
    return () => {
      live = false;
    };
  }, [firstDept]);
}
