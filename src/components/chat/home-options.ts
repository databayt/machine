"use client";

// chat — the home's option rows and the route the chat is on
import { type HomeOption, intentRows, mergeHome, optionsFromBoard, optionsFromQuick } from "./options";
import { topPrompts } from "../gate/pool-pure";
import { openRoute, workingRoute } from "./accept";
import type { Bag11 } from "./chat-bag";

export function homeOptions(s: Bag11) {
  const {
    messages, board, fKey, isAr, boardAll, pack, ctx, pool, scored, ranked, turnOptions, intentView, routes, routeId,
  } = s;
  const empty = messages.length === 0;
  // The older path, for a kun with no `board --all`: the board of this department and repo, the pool and "for you", merged.
  const boardOptions: HomeOption[] = board?.base === fKey ? optionsFromBoard(board.value, isAr) : [];
  const quickOptions: HomeOption[] = board?.base === fKey || boardAll?.key === fKey ? optionsFromQuick(pack?.quick_actions ?? [], ctx.repo, isAr) : [];
  const poolOptions: HomeOption[] =
    pool.dept === ctx.dept
      ? topPrompts(pool.list, ctx.dept, Date.now(), 3).map((text) => ({
          key: `pool:${text}`,
          formula: null,
          logId: null,
          label: text,
          icon: null,
          set: {},
          prompt: text,
          route: null,
          refine: false,
          labelEn: text,
        }))
      : [];
  // A newcomer's setup rows (the turn's `do` items) take the place of all three; otherwise the ranked board, else the merge.
  const setupRows = turnOptions.filter((o) => o.key.startsWith("turn:do:"));
  const options: HomeOption[] = setupRows.length > 0 ? setupRows : scored && scored.length > 0 ? scored : mergeHome(turnOptions, poolOptions, boardOptions, quickOptions);
  /** The rest of the ranked top ten for "More": only with the ranked board and no setup rows. */
  const more: HomeOption[] | null = setupRows.length === 0 && scored && scored.length > 0 && ranked ? ranked : null;
  /** While the box asks for a detail of the message, its options take the place of the rows. */
  const intentList = intentView?.options.length ? intentRows(intentView.slot, intentView.options) : null;
  /** The route that carries work on: the first that is not plan mode. */
  const working = workingRoute(routes);
  const chosen = routes.find((r) => r.id === routeId) ?? openRoute(routes, pack?.default_route, messages.findLast((m) => m.role === "assistant" && !m.local));
  return {
    empty, boardOptions, quickOptions, poolOptions, options, more, intentList, chosen, working,
  };
}
