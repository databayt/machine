import { useMemo, useState } from "react";

import { usePickedRepos } from "../repositories/picked";
import { pickLocalFiles } from "../media/actions";
import type { WaChat } from "../support/types";
import type { PickKind } from "../media/kinds";
import { type Attachment, fromLink, fromPath, fromRepo, mergeAttachments } from "./attach";
import { copy, tr } from "./config";

export type WaState = { open: boolean; chats: WaChat[] | null; failed: boolean; query: string };

/**
 * What the + menu and the chips above the box hold: the open flag, the WhatsApp list, the link input, the attachments,
 * the picked repos and the one muted notice line. (Hooks `plus`..`repoChips` of the composer, in their original order.)
 */
export function useComposerAttach(t: ReturnType<typeof tr>, onAttachVideo?: (path: string) => void) {
  const [plus, setPlusRaw] = useState(false);
  /** + → WhatsApp: the chat list replaces the menu's rows; null until loaded, a string when the read failed. */
  const [wa, setWa] = useState<WaState>({ open: false, chats: null, failed: false, query: "" });
  /** + → Link: the row turns into an input in place; `bad` shows one muted line. */
  const [link, setLink] = useState({ open: false, value: "", bad: false });
  const setPlus = (o: boolean) => {
    setPlusRaw(o);
    if (!o) {
      setWa((w) => ({ ...w, open: false, query: "" }));
      setLink({ open: false, value: "", bad: false });
    }
  };
  const openWhatsApp = () => {
    setWa((w) => ({ ...w, open: true }));
    // The support desk's code loads only when the WhatsApp picker opens.
    import("../support/actions").then((m) => m.waChats()).then(
      (chats) => setWa((w) => ({ ...w, chats, failed: false })),
      () => setWa((w) => ({ ...w, chats: [], failed: true })),
    );
  };
  /** `+` is one flat attach menu; "Link" turns its row into an input in place. */
  const [attached, setAttached] = useState<Attachment[]>([]);
  /** Repos picked on the Repos tab: they ride every message until unpicked there or here. */
  const { picked, remove: unpick, toggle: pickRepo } = usePickedRepos();
  /** One muted line under the chips: why a send did not start. It goes at the next key. */
  const [notice, setNotice] = useState<string | null>(null);
  const repoChips = useMemo(() => picked.map(fromRepo), [picked]);
  const add = (more: Attachment[]) =>
    setAttached((have) => mergeAttachments(have, more));
  const addFiles = async (kind: PickKind) => {
    setPlus(false);
    const paths = await pickLocalFiles(t(copy.pickFiles), kind).catch(() => []);
    if (paths.length) add(paths.map(fromPath));
    if (kind === "video" && paths[0]) onAttachVideo?.(paths[0]);
  };
  /** An address typed in + → Link: attached as a reference, or one muted line says it is not one. */
  const addLink = () => {
    const a = fromLink(link.value);
    if (!a) return setLink((s) => ({ ...s, bad: true }));
    add([a]);
    setPlus(false);
  };
  return { plus, setPlus, wa, setWa, link, setLink, openWhatsApp, attached, setAttached, picked, unpick, pickRepo, notice, setNotice, repoChips, add, addFiles, addLink };
}
