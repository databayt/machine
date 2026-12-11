import { fromCrm, fromItem } from "./attach";
import { insertTag, removeMention } from "./mention-pure";
import { issueAttachment } from "./issue-mention-pure";
import { sessionAttachment } from "./session-mention-pure";
import type { SlashEntry } from "./keywords";
import type { ComposerEnv } from "./composer-env";
import type { composerWrite } from "./composer-write";

/** A row of the "/" or "@" menu was picked (a click or Tab/Enter): a tag, a formula, a command or a skill goes into the box. */
export function composerPick(env: ComposerEnv, w: ReturnType<typeof composerWrite>) {
  const { props, isAr, text, setWritten, at, ed, fl, mn } = env;
  const { onPickFormula, modelPicker } = props;
  const { add, picked, pickRepo } = at;
  const { ref, caret, setCaret } = ed;
  const { setSlashOff } = fl;
  const { menu, mention, found, sessions, issues, slashKey } = mn;
  const { writeFilled, openPicker, sendNow } = w;
  const pickSlash = async (e: SlashEntry, clicked = false) => {
    if (!menu || e.kind === "note") return;
    // "#": the issue's number is written and its address joins the attachments, as a chip.
    if (e.kind === "issue" && menu.kind === "issue") {
      const issue = issues.issues?.find((i) => i.url === e.id);
      if (issue) add([issueAttachment(issue)]);
      const ins = `${e.value ?? e.name} `;
      const out = text.slice(0, menu.start) + ins + text.slice(caret).replace(/^ /, "");
      const to = menu.start + ins.length;
      setWritten(out);
      requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(to, to);
        setCaret(to);
      });
      return;
    }
    // A path ends the tag (a file, or "This folder") or goes on into the folder; an asset joins the attachments and the typed "@word" goes.
    // A model is written as `@opus` and nothing else: the chat's own model never moves. A session becomes a chip that cites it by reference.
    if ((e.kind === "path" || e.kind === "asset" || e.kind === "place" || e.kind === "repo" || e.kind === "record" || e.kind === "model" || e.kind === "session") && mention) {
      let next: { text: string; caret: number };
      if (e.kind === "path" || e.kind === "place" || e.kind === "model") next = insertTag(text, mention, caret, e.value ?? e.name, e.kind === "model" || !!e.complete);
      else {
        if (e.kind === "session") {
          const peer = sessions?.find((p) => p.id === e.id);
          if (peer) add([sessionAttachment(peer)]);
        } else if (e.kind === "asset") {
          const item = found.assets?.find((a) => a.id === e.id);
          if (item) add([fromItem(item, isAr)]);
        } else if (e.kind === "repo") {
          // As the Repos tab does: the repo is picked (it rides every message until unpicked), unless it already is.
          const p = found.repos?.find((r) => r.key === e.id);
          if (p && !picked.some((x) => x.key === p.key)) pickRepo(p);
        } else {
          const h = found.crm?.state === "ok" ? found.crm.rows.find((r) => `${r.repo}:${r.sub}:${r.id}` === e.id) : undefined;
          if (h) add([fromCrm(h, h.repo, h.sub)]);
        }
        next = removeMention(text, mention, caret);
      }
      setWritten(next.text);
      requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(next.caret, next.caret);
        setCaret(next.caret);
      });
      return;
    }
    if (e.kind === "formula") {
      const out = await onPickFormula?.(e.id).catch(() => null);
      if (out) writeFilled(out);
      else setSlashOff(slashKey);
      return;
    }
    // Clicking `/model` opens the picker, the same as sending it bare; Tab still completes it so an argument can follow.
    if (clicked && e.kind === "command" && e.name === "model" && modelPicker) return openPicker();
    // A command or one of its arguments that needs nothing more runs now; otherwise it is written and the menu goes on
    // (a command that takes an argument opens that argument's rows).
    if (e.kind === "command" || e.kind === "argument") {
      const done = e.kind === "command" ? `/${e.name}` : `${text.slice(0, menu.start)}${e.value ?? ""}`;
      if (e.complete) return sendNow(done);
      const ins = `${done} `;
      setWritten(ins);
      requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(ins.length, ins.length);
        setCaret(ins.length);
      });
      return;
    }
    const ins = `/${e.name} `;
    const out = text.slice(0, menu.start) + ins + text.slice(caret);
    const at = menu.start + ins.length;
    setWritten(out);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(at, at);
      setCaret(at);
    });
  };
  return pickSlash;
}
