import { useEffect, useMemo } from "react";
import { isTauri } from "@tauri-apps/api/core";

import { type CommandName, type Menu, slashMenu } from "./command-pure";
import { mentionContext, mentionEntries } from "./mention-pure";
import { useMention } from "./use-mention";
import type { Edit, Fields } from "./composer-env";
import type { ComposerProps } from "./composer-props";

/**
 * The menu of the word after "/" (commands at the message start, formulas, skills) or of a command's argument (`/model op`).
 * The "@" menu (files, then assets) takes the place of the "/" menu while a tag is under the caret: they are never open together.
 */
export function useComposerMenu(text: string, isAr: boolean, menuPlacement: NonNullable<ComposerProps["menuPlacement"]>, props: Pick<ComposerProps, "repo" | "slashEntries" | "commandTools" | "commandArgs" | "onCommandOpen" | "onMenuFlow">, ed: Edit, fl: Fields) {
  const { repo, slashEntries, commandTools, commandArgs, onCommandOpen, onMenuFlow } = props;
  const { caret } = ed;
  const { slashIdx, setSlashIdx, slashOff, pickerOpen } = fl;
  const mentionOn = typeof window !== "undefined" && isTauri();
  const mention = useMemo(() => (mentionOn ? mentionContext(text, caret) : null), [mentionOn, text, caret]);
  const found = useMention(mention, repo || null, mentionOn);
  const mentionMenu = useMemo<Menu | null>(
    () =>
      mention
        ? {
            kind: "mention",
            start: mention.start,
            fragment: mention.fragment,
            key: `@:${mention.start}:${mention.fragment}`,
            items: mentionEntries({ fragment: mention.fragment, files: found.files, assets: found.assets, sources: found.sources, repos: found.repos, crm: found.crm, isAr }),
            exact: false,
          }
        : null,
    [mention, found, isAr],
  );
  const slashOnly = useMemo(() => slashMenu(text, caret, slashEntries, commandTools ?? null, commandArgs), [text, caret, slashEntries, commandTools, commandArgs]);
  const menu = mentionMenu ?? slashOnly;
  const slashKey = menu ? menu.key : null;
  const slashItems = menu?.items ?? [];
  const argCommand = menu?.kind === "argument" ? (/^\s*\/([A-Za-z-]+)/.exec(text)?.[1]?.toLowerCase() as CommandName | undefined) : undefined;
  useEffect(() => {
    if (argCommand) onCommandOpen?.(argCommand);
  }, [argCommand, onCommandOpen]);
  // A note (a reason, "type two letters") is shown alone and is never picked: Enter and Tab go on to send as for any text.
  const slashOpen = slashItems.some((e) => e.kind !== "note") && slashKey !== slashOff;
  const noteShown = !slashOpen && slashItems.length > 0 && slashKey !== slashOff;
  useEffect(() => setSlashIdx(0), [slashKey]);
  const slashAt = Math.min(slashIdx, Math.max(slashItems.length - 1, 0));
  // A menu in the page moves the box up: the chat keeps its end in view.
  const menuShown = pickerOpen || slashOpen || noteShown;
  useEffect(() => {
    if (menuShown && menuPlacement === "flow") onMenuFlow?.();
  }, [menuShown, menuPlacement, onMenuFlow, slashItems.length]);
  return { mentionOn, mention, found, menu, slashKey, slashItems, slashOpen, noteShown, slashAt };
}
