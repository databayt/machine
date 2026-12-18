import type { MutableRefObject } from "react";

import { resolveTags } from "../files/actions";
import { recordEdit } from "../gate/actions";
import { type Attachment, mergeAttachments, withReferences } from "./attach";
import { dirsOf, isFileTag, parseTags, tagAttachments } from "./mention-pure";
import { isModelTag } from "./model-mention-pure";
import { withCite } from "./cite-pure";
import { getCite, setCite } from "./cite-store";
import { editsOf } from "./live-pure";
import type { ComposerEnv } from "./composer-env";
import type { composerWrite } from "./composer-write";

/** Send: the private check, the "@" tags resolved into attachments (one second at most), then the words go and the box empties. */
export function composerSubmit(env: ComposerEnv, w: ReturnType<typeof composerWrite>, resolving: MutableRefObject<boolean>) {
  const { props, text, setText, at, ed, fl, mn, sh } = env;
  const { busy, canSend, onSend, voice, repo, modelPicker, queue } = props;
  const { repoChips, attached, setAttached, setNotice } = at;
  const { beforeRefine, dismissed } = ed;
  const { dictated, heardFull } = fl;
  const { mentionOn } = mn;
  const { hasText } = sh;
  const { openPicker } = w;
  const submit = () => {
    if ((busy && !queue) || !hasText || resolving.current) return;
    if (modelPicker && /^\s*\/model\s*$/i.test(text)) return openPicker();
    const sent = text;
    const stop = canSend?.(sent, attached.some((a) => a.kind === "crm")) ?? null;
    if (stop) return setNotice(stop);
    // A model named in the words (`@opus`) is text for the agent: it is never looked up as a path.
    const tags = mentionOn ? parseTags(sent).filter((x) => isFileTag(x.path) && !isModelTag(x.path, props.mentionModels)) : [];
    const go = (tagged: Attachment[]) => {
      const voiced = dictated.current !== null && sent.includes(dictated.current);
      // A dictated word the person changed before sending is a lesson: heard -> sent (the gate learns pairs seen twice). Never from a private chat.
      const heard = heardFull.current;
      heardFull.current = null;
      if (heard && voice?.dept && !voice.private) for (const p of editsOf(heard, sent)) void recordEdit(p.heard, p.sent, voice.dept);
      dictated.current = null;
      const refs = mergeAttachments([...repoChips, ...attached], tagged);
      // A quote picked in a reply goes first, as `> ` lines; it is spent with this send.
      onSend(withReferences(withCite(sent, getCite()), refs), voiced ? "voice" : "typed", dirsOf(refs));
      setCite(null);
      dismissed.current = null;
      // Words typed while the tags were being looked up stay in the box.
      setText((now) => (now === sent ? "" : now.startsWith(sent) ? now.slice(sent.length).trimStart() : now));
      beforeRefine.current = null;
      setAttached([]);
    };
    if (!tags.length) return go([]);
    // The tags that exist join the attachments (the References block carries their absolute path); the words stay as typed.
    // A tag that does not exist stays plain text, and a read that fails or takes over a second sends without them.
    resolving.current = true;
    const paths = [...new Set(tags.map((x) => x.path))];
    const timeout = new Promise<null>((r) => setTimeout(() => r(null), 1000));
    void Promise.race([resolveTags(paths, repo || null).catch(() => null), timeout])
      .then((found) => go(found ? tagAttachments(found) : []))
      .finally(() => {
        resolving.current = false;
      });
  };
  return submit;
}
