import { useEffect, useMemo } from "react";
import { isTauri } from "@tauri-apps/api/core";

import { type CommandName, type Menu, slashMenu } from "./command-pure";
import { mentionContext, mentionEntries } from "./mention-pure";
import { dollarMenu } from "./dollar-pure";
import { filterIssues, hashContext, issueNote, issueRows } from "./issue-mention-pure";
import { repoName, useIssues, useSessions } from "./use-trigger-data";
import { useMention } from "./use-mention";
import type { Edit, Fields } from "./composer-env";
import type { ComposerProps } from "./composer-props";

/**
 * The menu of the word after "/" (commands at the message start, formulas, skills) or of a command's argument (`/model op`).
 * The "@" menu (files, then assets) takes the place of the "/" menu while a tag is under the caret: they are never open together.
 */
export function useComposerMenu(text: string, isAr: boolean, menuPlacement: NonNullable<ComposerProps["menuPlacement"]>, props: Pick<ComposerProps, "repo" | "slashEntries" | "commandTools" | "commandArgs" | "onCommandOpen" | "onMenuFlow" | "mentionModels" | "sessionId">, ed: Edit, fl: Fields) {
  const { repo, slashEntries, commandTools, commandArgs, onCommandOpen, onMenuFlow, mentionModels, sessionId } = props;
  const { caret } = ed;
  const { slashIdx, setSlashIdx, slashOff, pickerOpen } = fl;
  const mentionOn = typeof window !== "undefined" && isTauri();
  const mention = useMemo(() => (mentionOn ? mentionContext(text, caret) : null), [mentionOn, text, caret]);
  const found = useMention(mention, repo || null, mentionOn);
  // The other sessions, read while an "@" is open; null hides the Sessions group (the command is missing).
  const sessions = useSessions(mentionOn && !!mention);
  // "#": the open issues of the chat's repo, read while one is typed. No repo, no menu.
  const hash = useMemo(() => (mentionOn && !mention && repoName(repo) ? hashContext(text, caret) : null), [mentionOn, mention, repo, text, caret]);
  const issues = useIssues(!!hash, repo || null);
  // Models load lazily: the first "@" asks for them as `/model` does.
  const mentionOpen = !!mention;
  useEffect(() => {
    if (mentionOpen) onCommandOpen?.("model");
  }, [mentionOpen, onCommandOpen]);
  const mentionMenu = useMemo<Menu | null>(
    () =>
      mention
        ? {
            kind: "mention",
            start: mention.start,
            fragment: mention.fragment,
            key: `@:${mention.start}:${mention.fragment}`,
            items: mentionEntries({ fragment: mention.fragment, files: found.files, assets: found.assets, sources: found.sources, repos: found.repos, crm: found.crm, models: mentionModels, sessions, ownSession: sessionId ?? null, isAr }),
            exact: false,
          }
        : null,
    [mention, found, isAr, mentionModels, sessions, sessionId],
  );
  const hashMenu = useMemo<Menu | null>(() => {
    if (!hash) return null;
    const rows = issueRows(filterIssues(issues.issues, hash.fragment));
    const items = rows.length ? rows : issues.reason && !issues.issues?.length ? [issueNote("error", isAr, issues.reason)] : [];
    return { kind: "issue", start: hash.start, fragment: hash.fragment, key: `#:${hash.start}:${hash.fragment}`, items, exact: false };
  }, [hash, issues, isAr]);
  const dollarOnly = useMemo<Menu | null>(() => dollarMenu(text, caret, slashEntries), [text, caret, slashEntries]);
  const slashOnly = useMemo(() => slashMenu(text, caret, slashEntries, commandTools ?? null, commandArgs), [text, caret, slashEntries, commandTools, commandArgs]);
  // The menus never open together: "@", then "#", then "$", then "/".
  const menu = mentionMenu ?? hashMenu ?? dollarOnly ?? slashOnly;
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
  return { mentionOn, mention, found, sessions, issues, menu, slashKey, slashItems, slashOpen, noteShown, slashAt };
}
