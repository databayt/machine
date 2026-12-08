"use client";

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpIcon,
  SettingsIcon,
  ClapperboardIcon,
  FileIcon,
  FileTextIcon,
  FolderIcon,
  ImageIcon,
  LinkIcon,
  LoaderIcon,
  LockIcon,
  CloudIcon,
  UserRoundIcon,
  MessageCircleIcon,
  MusicIcon,
  SearchIcon,
  SparklesIcon,
  UsersIcon,
  ChevronLeftIcon,
  PlusIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { Locale } from "@/components/local/config";
import { VoiceButton } from "../voice/content";
import { usePickedRepos } from "../repositories/picked";
import { pickLocalFiles } from "../media/actions";
import type { WaChat } from "../support/types";
import { isTauri } from "@tauri-apps/api/core";
import type { PickKind } from "../media/kinds";
import { type PlusRow, usablePlus } from "../gear/pure";
import {
  type Attachment,
  fromLink,
  fromPath,
  fromItem,
  fromCrm,
  fromRepo,
  mergeAttachments,
  fromWhatsApp,
  withReferences,
} from "./attach";
import { copy, tr } from "./config";
import { ComposerChip } from "./composer-chip";
import {
  type Chip,
  type SkillMatch,
  type SlashEntry,
  firstOpenSlot,
  shouldProbe,
  underlineSpans,
} from "./keywords";
import { type CommandName, type Menu, slashMenu } from "./command-pure";
import { dirsOf, insertTag, isFileTag, maskTags, mentionContext, mentionEntries, parseTags, removeMention, tagAttachments } from "./mention-pure";
import { dropCrmTags, readableRefs } from "./private-pure";
import { mentionCopy } from "./mention-config";
import { useMention } from "./use-mention";
import { resolveTags } from "../files/actions";
import { applyOption, cleanOptions, hasArabic, moveHighlight } from "../intent/pure";
import { restOf, takesSuggestion } from "./suggest-pure";
import type { IntentControl, IntentHint, IntentOption, IntentView } from "../intent/types";
import { SlashMenu, slashOptionId, type MenuPlacement } from "./slash";
import type { GateSource } from "../gate/types";
import { recordEdit, recordReject } from "../gate/actions";
import { completeTerm, detectTerms } from "../gate/spell";
import {
  type AppliedFix,
  type SpellKit,
  editsOf,
  lastWord,
  liveFix,
  mergeSpans,
  pairKey,
  polishDictation,
  segments,
  undoFix,
} from "./live-pure";

/** A brief an option writes into the box; a new object (`n`) is a new fill. */
export interface Fill {
  text: string;
  /** Focus the box with the caret at the end (a leaf was chosen). */
  focus: boolean;
  /** Then enrich it: refine gathers the references and context into the brief. */
  refine?: boolean;
  n: number;
}

/** The circumference of the auto-start ring (r = 16). */
const RING_C = 2 * Math.PI * 16;

/** About six lines of text before the box scrolls. */
const MAX_HEIGHT_PX = 168;

/**
 * The chatgpt.com composer: one white pill with a soft shadow. `+` sits inside at the start (the attach
 * menu), the text grows to six lines, then the mic (dictation) and one dark round button at the end:
 * the gear while the box is empty, a send arrow once there is text (never both), or a stop square while a turn runs. Enter sends, Shift+Enter breaks a line.
 */
export function Composer({
  lang,
  onSend,
  onStop,
  busy,
  autoFocus,
  initialText,
  repo,
  fill,
  onRefine,
  onDraft,
  onProbe,
  ghost,
  hint,
  onPickOption,
  onSkipSlot,
  onIntent,
  intentControl,
  onAcceptChip,
  onDismissChip,
  skillMatches,
  slashEntries,
  commandTools,
  commandArgs,
  onCommandOpen,
  onPickFormula,
  onAttachVideo,
  settings,
  plus: plusRows,
  onOpenSource,
  spell,
  voice,
  block,
  onFocusHere,
  canSend,
  menuPlacement = "over",
  onMenuFlow,
  modelPicker,
  next,
  onNextUsed,
  chip: topChip,
}: {
  lang: Locale;
  chip?: { label: string; onRemove: () => void } | null;
  /** The /social/publish pattern: a gear beside send that opens the settings panel above the box (the film). */
  settings?: {
    available: boolean;
    open: boolean;
    onToggle: () => void;
    panel?: React.ReactNode;
    /** The panel's choices compose a request: its sentence shows above the box and the round button sends it. */
    composed?: { sentence: string } | null;
    /** The round button: starts the composed request (it is sent, the panel closes). */
    onStart?: () => void;
    /** The ring around the round button: how near the request is to starting by itself, 0..1; null or absent: none. */
    progress?: number | null;
    /** Tab: the composed request's filled prompt (the panel closes), to drop into the box for editing; null when it could not be filled. */
    onDraftComposed?: () => Promise<string | null>;
  };
  /** `voice` when the words were dictated with the mic (and not rewritten since), else `typed`. */
  onSend: (text: string, source: GateSource, dirs?: string[]) => void;
  onStop: () => void;
  busy: boolean;
  autoFocus?: boolean;
  /** Fills the box without sending (a starter from the menu). */
  initialText?: string;
  /** The selected repository: its media library feeds the attach menu. */
  repo?: string;
  /** An option's brief: replaces the text, "" clears it. */
  fill?: Fill | null;
  /** Rewrites the text as a professional brief; null when it could not. */
  onRefine?: (text: string) => Promise<string | null>;
  /** Told the box's text on every change (the held task's Submit reads it as the summary). */
  onDraft?: (text: string) => void;
  /** After a pause on a draft of three words or more: the formula or skill the text names, or null. */
  onProbe?: (text: string) => Promise<Chip | null>;
  /** Tab on a formula chip: fills it (the station's script) and returns the prompt, or null. */
  /** `sent`: the box's words with its References block and folders, so a request the chip starts carries what the message would have. */
  onAcceptChip?: (chip: Extract<Chip, { kind: "formula" }>, sent: { text: string; dirs: string[] }) => Promise<string | null>;
  /** Esc on a formula chip: the station logs the dismissal. */
  onDismissChip?: (chip: Chip) => void;
  /** The completion of the line under the caret (the gate's pool), shown as muted ghost text; Tab accepts. Null: none. */
  ghost?: (prefix: string) => Promise<string | null>;
  /** The likely next message after a reply: grey in the empty box, and its rest while the person types along it. */
  next?: string | null;
  /** The person took it. */
  onNextUsed?: () => void;
  /**
   * What the first message still lacks (Rust reads it, offline): the detail it asks next as muted text after the caret, and up to
   * three options for it. It gets the text as it would be sent, references block included. The words are a hint, not a
   * completion (Tab does not insert them); an option is picked with the arrows and Enter, Tab, or a tap.
   */
  hint?: (text: string) => Promise<IntentHint | null>;
  /** An option was picked for a detail: the words are in the box already; the home remembers the pick. */
  onPickOption?: (slot: string, option: IntentOption) => void;
  /** Esc, or ✕ on a row, passed over a detail: it is not asked again for this message. */
  onSkipSlot?: (slot: string) => void;
  /** What the rows under the box should show, or null when there is nothing to pick. */
  onIntent?: (view: IntentView | null) => void;
  /** Lets the rows under the box pick an option or pass over the detail. */
  intentControl?: { current: IntentControl | null };
  /** The skills the text names (underlined inline); pure and cheap, it runs on every change. */
  skillMatches?: (text: string) => SkillMatch[];
  /** The "/" menu's rows: formulas, the pack's skills, the other skills. */
  slashEntries?: SlashEntry[];
  /** The tools installed here (a tool's command is offered only for one that is); null until known. */
  commandTools?: ReadonlySet<string> | null;
  /** The completions of a command's argument (`/model op`): rows already filtered; empty closes the menu. */
  commandArgs?: (command: CommandName, fragment: string) => SlashEntry[];
  /** A command's argument is being typed: the caller may read what the completions need (models are read lazily). */
  onCommandOpen?: (command: CommandName) => void;
  /** A formula picked from the "/" menu: filled with no slots; the prompt, or null. */
  onPickFormula?: (id: string) => Promise<string | null>;
  /** A video chosen through + → Videos (its absolute path): the film's source for a formula that has the slot. */
  onAttachVideo?: (path: string) => void;
  /**
   * The "+" menu's rows as kun sends them (`attach` pickers, `action` formulas, `source` tabs of the gear), in its
   * order. Null or missing: today's five rows (Images, Videos, Audio, Documents, WhatsApp). A row with no handler is hidden.
   */
  plus?: PlusRow[] | null;
  /** A `source` row was tapped: opens the gear on the tab that draws it. Without it, source rows are hidden. */
  onOpenSource?: (source: string) => void;
  /** Live spelling: the gate dictionary, the known terms (skills, agents, repos, blocks, people) and what the text may name. */
  spell?: SpellKit;
  /** What the chat is about, for the dictation's hotwords and the edits it learns from. */
  voice?: { dept: string; repo: string; sub: string; block: string };
  /** The focused block, to tell a detected one from it. */
  block?: string;
  /** A repo or block the text names was tapped ("focus here"): the home switches to it. Never automatic. */
  onFocusHere?: (kind: "repo" | "block", term: string) => void;
  /** Asked before a send starts: a sentence when it must not (a private chat, an agent that may not read it): the words stay in the box. */
  canSend?: (text: string, withCrm: boolean) => string | null;
  /** Where the "/" and "@" menus and the model picker open: `over` the lines under the box (the home) or `flow` in the page under it (a chat). */
  menuPlacement?: MenuPlacement;
  /** A `flow` menu opened or changed: the chat keeps its end in view. */
  onMenuFlow?: () => void;
  /** The model picker a bare `/model` opens, in the menu's place; without it a bare `/model` is answered in the chat. */
  modelPicker?: (p: { onClose: () => void; placement: MenuPlacement }) => React.ReactNode;
}) {
  const isAr = lang === "ar";
  const t = tr(isAr);
  const [text, setText] = useState(initialText ?? "");
  const [plus, setPlusRaw] = useState(false);
  /** + → WhatsApp: the chat list replaces the menu's rows; null until loaded, a string when the read failed. */
  const [wa, setWa] = useState<{ open: boolean; chats: WaChat[] | null; failed: boolean; query: string }>({ open: false, chats: null, failed: false, query: "" });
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
  const ref = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const settingsOpen = !!settings?.open;
  const closeSettings = useRef(settings?.onToggle);
  closeSettings.current = settings?.onToggle;
  /** A press anywhere outside the box (and outside a menu it popped up) closes the settings panel. */
  useEffect(() => {
    if (!settingsOpen) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || formRef.current?.contains(target)) return;
      if (target.closest("[data-radix-popper-content-wrapper],[data-radix-portal],[role='menu'],[role='listbox'],[role='dialog']")) return;
      closeSettings.current?.();
    };
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, [settingsOpen]);
  const [refining, setRefining] = useState(false);
  const [refineError, setRefineError] = useState(false);
  /** The text before the last refine, and what refine wrote: ⌘Z swaps back while it is untouched. */
  const beforeRefine = useRef<{ before: string; after: string } | null>(null);
  const [caret, setCaret] = useState(0);
  /** The text with its "@" tags blanked: skills, terms, probes and completions read the words, never a path. */
  const plain = useMemo(() => maskTags(text), [text]);
  const [chip, setChip] = useState<Chip | null>(null);
  /** A formula the person dismissed with Esc stays quiet until the box empties or is sent. */
  const dismissed = useRef<string | null>(null);
  const probeSeq = useRef(0);
  /** Text the composer wrote itself (a fill, refine, Tab): never probed again. */
  const skipProbe = useRef<string | null>(null);
  const probeRef = useRef(onProbe);
  probeRef.current = onProbe;
  const [slashIdx, setSlashIdx] = useState(0);
  const [slashOff, setSlashOff] = useState<string | null>(null);
  /** The model picker is open (a bare `/model`): it takes the menu's place and the keyboard until it closes. */
  const [pickerOpen, setPickerOpen] = useState(false);
  const [overflowing, setOverflowing] = useState(false);
  const listId = useId();
  /** Sets text the composer wrote itself. */
  const setWritten = (v: string) => {
    skipProbe.current = v;
    setText(v);
  };

  /** The last dictated piece: the next send is `voice` while the box still holds it. */
  const dictated = useRef<string | null>(null);
  /** The completion shown after the caret, for the text it was asked for. */
  const [ghostText, setGhostText] = useState<{ forText: string; text: string; hint?: boolean } | null>(null);
  const ghostSeq = useRef(0);
  const [nextOff, setNextOff] = useState<string | null>(null);
  const ghostRef = useRef(ghost);
  ghostRef.current = ghost;
  const hintRef = useRef(hint);
  hintRef.current = hint;
  /** The detail the box asks, and its options, for the text they were asked for. */
  const [intent, setIntent] = useState<{ forText: string; hint: IntentHint; options: IntentOption[] } | null>(null);
  /** The highlighted option (null: the caret is in the text). */
  const [optionAt, setOptionAt] = useState<number | null>(null);
  /** A skip asks again for the same text. */
  const [intentTick, setIntentTick] = useState(0);
  const optionsId = useId();
  const textRef = useRef(text);
  textRef.current = text;
  const spellRef = useRef(spell);
  spellRef.current = spell;
  /** The last autocorrect: Backspace right after it puts the original word back. */
  const applied = useRef<AppliedFix | null>(null);
  /** The caret to set once the text a fix wrote is in the box. */
  const pendingCaret = useRef<number | null>(null);
  /** The word just fixed, flashed for 300 ms. */
  const [flash, setFlash] = useState<[number, number] | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The live grey draft while dictating; appended at the end of the box like the final text. */
  const [voiceDraft, setVoiceDraft] = useState<string | null>(null);
  /** The text as the dictation left it, to learn what the person changed before sending. */
  const heardFull = useRef<string | null>(null);

  useEffect(() => {
    onDraft?.(dropCrmTags(text));
    setNotice(null);
  }, [text, onDraft]);

  // Ghost text: 150 ms after the last key, the pool completes the line under a caret that is at the end. A stale
  // answer is dropped; a slash command, a long text and an empty box have none. The reading of the request (what it still
  // lacks, and the options for it) is asked in the same pause and shows whatever the completion is.
  const ghosting = !!ghost || !!spell || !!hint;
  useEffect(() => {
    const seq = ++ghostSeq.current;
    const line = plain.slice(plain.lastIndexOf("\n") + 1);
    if (!ghosting || caret !== text.length || text.startsWith("/") || line.trim().length < 2 || text.length > 400 || text === skipProbe.current) {
      setGhostText(null);
      setIntent(null);
      return;
    }
    let retry: ReturnType<typeof setTimeout> | undefined;
    const h = setTimeout(() => {
      // The references go with the text as they would be sent, so an attachment or a picked repo counts as it does on Send.
      const said = Promise.resolve(hintRef.current?.(withReferences(plain, [...repoChips, ...readableRefs(attached)])) ?? null).catch(() => null);
      void Promise.all([Promise.resolve(ghostRef.current?.(line) ?? null).catch(() => null), said]).then(([g, read]) => {
        if (seq !== ghostSeq.current) return;
        const options = read ? cleanOptions(read.options) : [];
        setIntent(read ? { forText: text, hint: read, options } : null);
        setOptionAt(null);
        // The source may still be warming: one more ask for the options, if the text has not changed since.
        if (read && !options.length && read.retry) {
          retry = setTimeout(() => {
            void read.retry?.().then((more) => {
              if (seq !== ghostSeq.current) return;
              const next = cleanOptions(more);
              if (next.length) setIntent({ forText: text, hint: read, options: next });
            });
          }, 400);
        }
        if (g) return setGhostText({ forText: text, text: g });
        // The pool has nothing: complete the word under the caret from the known terms (a skill, repo or block name).
        const sp = spellRef.current;
        const done = sp ? completeTerm(lastWord(line), sp.known) : null;
        if (done?.tail) return setGhostText({ forText: text, text: done.tail });
        // Nothing to complete: what the request still lacks, said in grey (a hint, never inserted). An optional detail has no
        // grey words: its options show alone.
        setGhostText(read?.label ? { forText: text, text: (/\s$/.test(text) ? "" : " ") + read.label, hint: true } : null);
      });
    }, 150);
    return () => {
      clearTimeout(h);
      if (retry) clearTimeout(retry);
    };
  }, [text, caret, ghosting, repoChips, attached, intentTick]);

  // A fix wrote the text: the caret goes where the fix says, not to the end.
  useLayoutEffect(() => {
    const at = pendingCaret.current;
    const el = ref.current;
    if (at === null || !el) return;
    pendingCaret.current = null;
    el.setSelectionRange(at, at);
  }, [text]);
  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  // The questions hide the box (it stays mounted): out of sight it measures 0, so it is measured again when it comes back.
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSeen(el.offsetWidth > 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // `field-sizing: content` is not in Safari yet.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !el.offsetWidth) return;
    // While a dictation draft is on screen the sizer under the box sets the height (the textarea fills it).
    if (voiceDraft && !busy) {
      el.style.height = "";
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT_PX)}px`;
    setOverflowing(el.scrollHeight > MAX_HEIGHT_PX);
  }, [text, voiceDraft, busy, seen]);

  // After a pause the station reads the draft; a stale answer is dropped. Text the composer wrote
  // itself, a slash command and short drafts are never probed.
  const probing = !!onProbe;
  useEffect(() => {
    const seq = ++probeSeq.current;
    if (!probing || text === skipProbe.current || !shouldProbe(plain)) {
      setChip(null);
      return;
    }
    const h = setTimeout(() => {
      void probeRef
        .current?.(plain)
        .catch(() => null)
        .then((c) => {
          if (seq !== probeSeq.current) return;
          setChip(c && !(c.kind === "formula" && c.id === dismissed.current) ? c : null);
        });
    }, 250);
    return () => clearTimeout(h);
  }, [text, probing]);
  useEffect(() => {
    if (!text.trim()) dismissed.current = null;
  }, [text]);

  // The menu of the word after "/" (commands at the message start, formulas, skills) or of a command's argument (`/model op`).
  // The "@" menu (files, then assets) takes the place of the "/" menu while a tag is under the caret: they are never open together.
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
  const chipShown = chip && chip.forText === text && !slashOpen && !busy ? chip : null;
  // The route's words travel on the chip; they count only while the chip still belongs to this text.
  const routeWords = chip && chip.forText === text ? chip.words : undefined;
  // What the text names: repos, blocks, skills, subs, departments. They are underlined like skills; a repo or block that is
  // not the focused one offers a one-tap "focus here" (never a silent switch).
  const detected = useMemo(() => (spell && text && !overflowing ? detectTerms(plain, spell.detect) : []), [spell, text, plain, overflowing]);
  const spans = useMemo(
    () =>
      !overflowing && text
        ? mergeSpans(underlineSpans(skillMatches ? skillMatches(plain) : [], plain, routeWords), detected.map((d) => [d.start, d.end] as [number, number]))
        : [],
    [skillMatches, text, plain, overflowing, routeWords, detected],
  );
  const focusOffer = useMemo(
    () => detected.find((d) => (d.kind === "repo" && d.term !== repo) || (d.kind === "block" && d.term !== block)) ?? null,
    [detected, repo, block],
  );
  const flashing = flash && !overflowing ? flash : null;
  const polish = useMemo(() => (spell?.vocab ? (v: string) => polishDictation(v, spell.vocab!, spell.known) : undefined), [spell]);
  const setDraftNow = useCallback((d: string | null) => setVoiceDraft(d), []);

  /** Caret at the first open slot of a filled prompt (selected, so typing replaces it), else at the end. */
  const placeCaret = (out: string) =>
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      const slot = firstOpenSlot(out);
      el.setSelectionRange(slot ? slot[0] : out.length, slot ? slot[1] : out.length);
      setCaret(el.selectionStart);
    });
  /** A filled prompt replaces the draft; ⌘Z brings the draft back. */
  const writeFilled = (out: string) => {
    beforeRefine.current = { before: text, after: out };
    setWritten(out);
    placeCaret(out);
  };
  const acceptChip = async (c: Chip) => {
    // A route with no skill is only shown: there is nothing to put in the box.
    if (c.kind === "route") return;
    if (c.kind === "skill") {
      const out = `/${c.name} ${text}`;
      beforeRefine.current = { before: text, after: out };
      setWritten(out);
      placeCaret(out);
      return;
    }
    // The chip starts a request: the same private check a send makes comes first, and the attachments go with it.
    const refs = mergeAttachments([...repoChips, ...attached], []);
    const stop = canSend?.(text, attached.some((a) => a.kind === "crm")) ?? null;
    if (stop) return setNotice(stop);
    const out = await onAcceptChip?.(c, { text: withReferences(text, refs), dirs: dirsOf(refs) }).catch(() => null);
    if (out) writeFilled(out);
    else if (attached.length) setAttached([]);
  };
  const dismissChip = (c: Chip) => {
    if (c.kind === "formula") dismissed.current = c.id;
    setChip(null);
    onDismissChip?.(c);
  };
  /** Sends text as it stands (a command picked from the menu): the box empties like after Send. */
  const sendNow = (raw: string) => {
    if (busy) return;
    onSend(raw, "typed");
    dismissed.current = null;
    setText("");
    beforeRefine.current = null;
  };
  const pickSlash = async (e: SlashEntry, clicked = false) => {
    if (!menu || e.kind === "note") return;
    // A path ends the tag (a file, or "This folder") or goes on into the folder; an asset joins the attachments and the typed "@word" goes.
    if ((e.kind === "path" || e.kind === "asset" || e.kind === "place" || e.kind === "repo" || e.kind === "record") && mention) {
      let next: { text: string; caret: number };
      if (e.kind === "path" || e.kind === "place") next = insertTag(text, mention, caret, e.value ?? e.name, !!e.complete);
      else {
        if (e.kind === "asset") {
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

  // A starter fills the box; the caret goes to its end so the person carries on typing.
  useEffect(() => {
    const el = ref.current;
    if (el && initialText)
      el.setSelectionRange(el.value.length, el.value.length);
  }, [initialText]);

  // An option's brief replaces the box; the caret goes to its end so the person edits on.
  useEffect(() => {
    if (!fill) return;
    beforeRefine.current = null;
    setWritten(fill.text);
    if (fill.text && fill.refine) void refineRef.current(fill.text);
    if (fill.focus) {
      requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      });
    }
  }, [fill]);

  const refine = async (input: string = text) => {
    if (!onRefine || refining || !input.trim()) return;
    const before = input;
    setRefining(true);
    setRefineError(false);
    const out = await onRefine(before).catch(() => null);
    setRefining(false);
    if (!out) {
      setRefineError(true);
      return;
    }
    beforeRefine.current = { before, after: out };
    setWritten(out);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  const refineRef = useRef(refine);
  refineRef.current = refine;
  const hasText = !!text.trim();
  /** The open panel composes a request and the box is empty: the chip line shows and the round button sends it. */
  const ring = settings?.progress === null || settings?.progress === undefined ? null : Math.min(1, Math.max(0, settings.progress));
  const composedShown = settings?.open && settings.composed && !hasText && !busy ? settings.composed : null;
  /** The suggested next message, or what is left of it: never over a menu, a dictation or an attached draft, and not again once Esc closed it. */
  const nextRest = next && next !== nextOff && !topChip ? restOf(next, text) : null;
  const nextShown = nextRest && caret === text.length && !overflowing && !slashOpen && !composedShown && !busy && !voiceDraft ? nextRest : null;
  /** The ghost completion: only for the text it was asked for, with the caret at the end, and nothing else open. */
  const ghostShown: typeof ghostText =
    nextShown && text ? { forText: text, text: nextShown } : ghostText && ghostText.forText === text && caret === text.length && !overflowing && !slashOpen && !composedShown && !busy && !voiceDraft ? ghostText : null;
  /** The detail the box asks, for this text: only with the caret at the end, and nothing else open. */
  const intentShown =
    intent && intent.forText === text && caret === text.length && !overflowing && !slashOpen && !composedShown && !busy && !voiceDraft ? intent : null;
  const optionsShown = intentShown?.options ?? [];
  const optionsOpen = optionsShown.length > 0;
  const optionAtShown = optionAt !== null && optionAt < optionsShown.length ? optionAt : null;
  /** A pick writes its words after the text (the half-typed word it completes is cut), and the caret goes to the end of it. */
  const pickOption = (i: number) => {
    const o = optionsShown[i];
    const slot = intentShown?.hint.slot;
    if (!o || !slot || busy) return;
    const next = applyOption(text, o);
    applied.current = null;
    beforeRefine.current = null;
    setFlash(null);
    pendingCaret.current = next.length;
    setText(next);
    setCaret(next.length);
    setOptionAt(null);
    setIntent(null);
    onPickOption?.(slot, o);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.length, next.length);
      setCaret(next.length);
    });
  };
  /** Passes over the detail being asked: it is not asked again for this message, and the next one is. */
  const skipSlot = () => {
    const slot = (intentShown ?? intent)?.hint.slot;
    if (!slot) return;
    onSkipSlot?.(slot);
    setIntent(null);
    setOptionAt(null);
    setIntentTick((n) => n + 1);
  };
  if (intentControl) intentControl.current = { pick: pickOption, skip: skipSlot };
  // The rows stay while the next answer is on its way: without this the home's own rows would flash at every key. Only the
  // answer for this very text can be picked (`optionsShown`).
  const intentRowsFor = intent?.options.length && text.trim() && !overflowing && !slashOpen && !composedShown && !busy && !voiceDraft ? intent : null;
  const intentView = useMemo<IntentView | null>(
    () => (intentRowsFor ? { slot: intentRowsFor.hint.slot, options: intentRowsFor.options, highlighted: optionAtShown, listId: optionsId } : null),
    [intentRowsFor, optionAtShown, optionsId],
  );
  const onIntentRef = useRef(onIntent);
  onIntentRef.current = onIntent;
  useEffect(() => {
    onIntentRef.current?.(intentView);
  }, [intentView]);
  useEffect(() => () => onIntentRef.current?.(null), []);
  const draftComposed = async () => {
    const out = await settings?.onDraftComposed?.().catch(() => null);
    if (out) writeFilled(out);
  };
  /** A send is resolving its "@" tags: Enter and the button do nothing until it is on its way (one second at most). */
  const resolving = useRef(false);
  /** A bare `/model` opens the picker in place of a reply: the box empties (it held only the command) and the keyboard goes to the picker. */
  const openPicker = () => {
    setText("");
    beforeRefine.current = null;
    setPickerOpen(true);
  };
  const closePicker = () => {
    setPickerOpen(false);
    // The box gets the keyboard back, with whatever it holds.
    requestAnimationFrame(() => ref.current?.focus());
  };
  const submit = () => {
    if (busy || !hasText || resolving.current) return;
    if (modelPicker && /^\s*\/model\s*$/i.test(text)) return openPicker();
    const sent = text;
    const stop = canSend?.(sent, attached.some((a) => a.kind === "crm")) ?? null;
    if (stop) return setNotice(stop);
    const tags = mentionOn ? parseTags(sent).filter((x) => isFileTag(x.path)) : [];
    const go = (tagged: Attachment[]) => {
      const voiced = dictated.current !== null && sent.includes(dictated.current);
      // A dictated word the person changed before sending is a lesson: heard -> sent (the gate learns pairs seen twice).
      const heard = heardFull.current;
      heardFull.current = null;
      if (heard && voice?.dept) for (const p of editsOf(heard, sent)) void recordEdit(p.heard, p.sent, voice.dept);
      dictated.current = null;
      const refs = mergeAttachments([...repoChips, ...attached], tagged);
      onSend(withReferences(sent, refs), voiced ? "voice" : "typed", dirsOf(refs));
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
  const add = (more: Attachment[]) =>
    setAttached((have) => mergeAttachments(have, more));
  const addFiles = async (kind: PickKind) => {
    setPlus(false);
    const paths = await pickLocalFiles(t(copy.pickFiles), kind).catch(() => []);
    if (paths.length) add(paths.map(fromPath));
    if (kind === "video" && paths[0]) onAttachVideo?.(paths[0]);
  };
  const inApp = typeof window !== "undefined" && isTauri();
  const pickers: { kind: PickKind; label: keyof typeof copy; Icon: typeof FileIcon }[] = [
    { kind: "image", label: "attachImages", Icon: ImageIcon },
    { kind: "video", label: "attachVideos", Icon: ClapperboardIcon },
    { kind: "audio", label: "attachAudio", Icon: MusicIcon },
    { kind: "document", label: "attachDocs", Icon: FileTextIcon },
  ];
  /** An address typed in + → Link: attached as a reference, or one muted line says it is not one. */
  const addLink = () => {
    const a = fromLink(link.value);
    if (!a) return setLink((s) => ({ ...s, bad: true }));
    add([a]);
    setPlus(false);
  };
  /** + → an action: the same fill a "/" pick makes. It writes the box and never sends. */
  const runAction = async (id: string) => {
    setPlus(false);
    const out = await onPickFormula?.(id).catch(() => null);
    if (out) writeFilled(out);
  };
  const formulaTitle = (id: string) => slashEntries?.find((e) => e.kind === "formula" && e.id === id)?.title;
  const sourceLabel = (r: PlusRow) => (r.label ? (isAr ? r.label.ar : r.label.en) : r.id === "crm" ? t(copy.plusCrm) : r.id === "support-panel" ? t(copy.plusDesk) : r.id);
  /** The rows kun asked for that this box can handle; null when it sent none (today's rows). */
  const plusShown = plusRows
    ? usablePlus(plusRows, {
        attach: ["image", "video", "audio", "document", "link", ...(inApp ? ["whatsapp"] : [])],
        formulas: onPickFormula && slashEntries ? slashEntries.filter((e) => e.kind === "formula").map((e) => e.id) : [],
        source: !!onOpenSource,
      })
    : null;
  const row =
    "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-[15px] transition-colors hover:bg-muted disabled:opacity-50";
  const icon =
    "flex size-10 shrink-0 items-center justify-center rounded-full transition-colors";

  return (
    <>
      <div className="relative">
      {/* The composed sentence is not drawn over the box (Abdout, 2026-12-02): Tab still fills it, silently. */}
      {/* Routing is silent: a route chip (the agent the text would go to) is never shown, only Tab-able skill and formula chips. */}
      {chipShown && chipShown.kind !== "route" && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            void acceptChip(chipShown);
          }}
          aria-label={t(copy.chipLabel)}
          dir={isAr ? "rtl" : "ltr"}
          className="absolute bottom-full start-5 mb-1.5 flex max-w-[calc(100%-2.5rem)] items-center gap-1.5 text-xs text-muted-foreground/80"
        >
          <span aria-hidden>⇥</span>
          <span>{t(copy.chipTab)}</span>
          <span aria-hidden>·</span>
          <span className="truncate" dir="auto">
            {chipShown.kind === "skill"
              ? [`/${chipShown.name}`, ...(chipShown.detail ?? [])].join(" · ")
              : [chipShown.label, ...chipShown.facts].join(" · ")}
          </span>
        </button>
      )}
      {focusOffer && onFocusHere && !busy && (focusOffer.kind === "repo" || focusOffer.kind === "block") && (
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={(e) => {
            e.preventDefault();
            onFocusHere(focusOffer.kind as "repo" | "block", focusOffer.term);
          }}
          dir={isAr ? "rtl" : "ltr"}
          className="absolute bottom-full end-5 mb-1.5 flex max-w-[45%] items-center gap-1.5 text-xs text-muted-foreground/80 transition-colors hover:text-foreground"
        >
          <span aria-hidden>⌖</span>
          <span className="truncate" dir="auto">
            {t(copy.focusHere).replace("{term}", focusOffer.term)}
          </span>
        </button>
      )}
      <form
        ref={formRef}
        onSubmit={(e) => {
          // The menu lives in this form, and React bubbles a dialog's submit up to it too (a CRM note, a phone).
          // Only the box's own submit may send.
          if (e.target !== e.currentTarget) return;
          e.preventDefault();
          submit();
        }}
        className="flex min-h-[60px] w-full flex-col rounded-[30px] border border-border/60 bg-background p-2 shadow-[0_4px_16px_-10px_rgb(0_0_0/0.10)] transition-shadow focus-within:shadow-[0_4px_18px_-10px_rgb(0_0_0/0.14)]"
      >
        {topChip && <ComposerChip label={topChip.label} onRemove={topChip.onRemove} removeLabel={t(copy.remove)} isAr={isAr} />}
        {repoChips.length + attached.length > 0 && (
          <ul
            dir={isAr ? "rtl" : "ltr"}
            className="flex flex-wrap gap-2 px-2 pb-1 pt-1"
          >
            {[...repoChips, ...attached].map((a) => (
              <li
                key={a.key}
                className="flex max-w-48 items-center gap-2 rounded-xl bg-muted/60 p-1 pe-1.5"
                title={a.kind === "crm" ? t(mentionCopy.crmPrivate) : undefined}
              >
                <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
                  {a.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- CDN url in a static export
                    <img
                      src={a.thumb}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  ) : a.kind === "video" ? (
                    <ClapperboardIcon className="size-5" aria-hidden />
                  ) : a.kind === "image" ? (
                    <ImageIcon className="size-5" aria-hidden />
                  ) : a.kind === "audio" ? (
                    <MusicIcon className="size-5" aria-hidden />
                  ) : a.kind === "folder" || a.kind === "repo" ? (
                    <FolderIcon className="size-5" aria-hidden />
                  ) : a.kind === "link" ? (
                    <LinkIcon className="size-5" aria-hidden />
                  ) : a.kind === "crm" ? (
                    <UserRoundIcon className="size-5" aria-hidden />
                  ) : a.kind === "cloud" ? (
                    <CloudIcon className="size-5" aria-hidden />
                  ) : a.kind === "whatsapp" ? (
                    <MessageCircleIcon className="size-5" aria-hidden />
                  ) : (
                    <FileIcon className="size-5" aria-hidden />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate text-xs" dir="auto">
                  {a.title}
                </span>
                {a.kind === "crm" && (
                  <LockIcon className="size-3 shrink-0 text-muted-foreground" role="img" aria-label={t(mentionCopy.crmPrivate)} />
                )}
                <button
                  type="button"
                  onClick={() =>
                    a.kind === "repo"
                      ? unpick(a.key.slice("repo:".length))
                      : setAttached((all) => all.filter((x) => x.key !== a.key))
                  }
                  aria-label={`${t(copy.remove)}: ${a.title}`}
                  className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
                >
                  <XIcon className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        {notice && (
          <p role="status" className="px-3 pb-1 text-xs text-muted-foreground" dir="auto">
            {notice}
          </p>
        )}
        <div className="flex w-full items-end gap-1">
          <Popover
            open={plus}
            onOpenChange={setPlus}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label={t(copy.attach)}
                title={t(copy.attach)}
                className={cn(
                  icon,
                  "text-foreground hover:bg-muted",
                  plus && "bg-muted",
                )}
              >
                <PlusIcon
                  className={cn(
                    "size-6 transition-transform",
                    plus && "rotate-45",
                  )}
                  strokeWidth={1.5}
                  aria-hidden
                />
              </button>
            </PopoverTrigger>
            <PopoverContent
              side="bottom"
              align="start"
              sideOffset={14}
              collisionPadding={16}
              dir={isAr ? "rtl" : "ltr"}
              className="w-64 max-w-[calc(100vw-2rem)] rounded-2xl p-1.5"
            >
              {wa.open ? (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => setWa((w) => ({ ...w, open: false, query: "" }))} aria-label={t(copy.back)} className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-muted">
                      <ChevronLeftIcon className="size-4 rtl:rotate-180" aria-hidden />
                    </button>
                    <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 focus-within:border-foreground/40">
                      <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                      <input
                        autoFocus
                        value={wa.query}
                        onChange={(e) => setWa((w) => ({ ...w, query: e.target.value }))}
                        placeholder={t(copy.searchChats)}
                        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                      />
                    </label>
                  </div>
                  {wa.chats === null ? (
                    <p className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground"><LoaderIcon className="size-4 animate-spin" aria-hidden /></p>
                  ) : wa.failed ? (
                    <p className="px-3 py-2 text-sm text-muted-foreground">{t(copy.chatsDenied)}</p>
                  ) : (
                    <ul className="max-h-72 overflow-y-auto">
                      {wa.chats
                        .filter((c) => !wa.query.trim() || c.name.toLowerCase().includes(wa.query.trim().toLowerCase()))
                        .slice(0, 80)
                        .map((c) => (
                          <li key={c.id}>
                            <button
                              type="button"
                              onClick={() => {
                                add([fromWhatsApp(c)]);
                                setPlus(false);
                              }}
                              className={row}
                            >
                              {c.group ? <UsersIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : <MessageCircleIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                              <span dir="auto" className="min-w-0 flex-1 truncate">{c.name}</span>
                            </button>
                          </li>
                        ))}
                      {wa.chats.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">{t(copy.noChats)}</li>}
                    </ul>
                  )}
                </div>
              ) : (
                <>
                  {plusShown && plusShown.length > 0 ? (
                    plusShown.map((r, i) => {
                      // A thin line between the attach rows and the rest.
                      const gap = i > 0 && plusShown[i - 1]!.kind === "attach" && r.kind !== "attach";
                      return (
                        <Fragment key={`${r.kind}:${r.id}`}>
                          {gap && <div role="separator" className="mx-3 my-1 h-px bg-border/60" />}
                          {r.kind === "attach" ? (
                            r.id === "whatsapp" ? (
                              <button type="button" onClick={openWhatsApp} className={row}>
                                <MessageCircleIcon className="size-4 text-muted-foreground" aria-hidden />
                                {t(copy.attachWhatsApp)}
                              </button>
                            ) : r.id === "link" ? (
                              link.open ? (
                                <div className="flex flex-col gap-1 px-1 py-1">
                                  <div className="flex items-center gap-1">
                                    <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 focus-within:border-foreground/40">
                                      <LinkIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                                      <input
                                        autoFocus
                                        value={link.value}
                                        onChange={(e) => setLink({ open: true, value: e.target.value, bad: false })}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            e.preventDefault();
                                            addLink();
                                          }
                                        }}
                                        dir="ltr"
                                        inputMode="url"
                                        placeholder={t(copy.linkPlaceholder)}
                                        aria-label={t(copy.attachLink)}
                                        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                                      />
                                    </label>
                                    <button type="button" onClick={addLink} disabled={!link.value.trim()} className="h-9 shrink-0 rounded-lg bg-foreground px-3 text-sm text-background disabled:opacity-40">
                                      {t(copy.add)}
                                    </button>
                                  </div>
                                  {link.bad && <p className="px-1 text-xs text-muted-foreground">{t(copy.linkInvalid)}</p>}
                                </div>
                              ) : (
                                <button type="button" onClick={() => setLink({ open: true, value: "", bad: false })} className={row}>
                                  <LinkIcon className="size-4 text-muted-foreground" aria-hidden />
                                  {t(copy.attachLink)}
                                </button>
                              )
                            ) : (
                              (() => {
                                const p = pickers.find((x) => x.kind === r.id);
                                return p ? (
                                  <button type="button" onClick={() => void addFiles(p.kind)} className={row}>
                                    <p.Icon className="size-4 text-muted-foreground" aria-hidden />
                                    {t(copy[p.label])}
                                  </button>
                                ) : null;
                              })()
                            )
                          ) : r.kind === "action" ? (
                            <button type="button" onClick={() => void runAction(r.id)} className={row}>
                              <SparklesIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                              <span dir="auto" className="min-w-0 flex-1 truncate">
                                {r.label ? (isAr ? r.label.ar : r.label.en) : (formulaTitle(r.id) ?? r.id)}
                              </span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPlus(false);
                                onOpenSource?.(r.id);
                              }}
                              className={row}
                            >
                              <SettingsIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                              <span dir="auto" className="min-w-0 flex-1 truncate">{sourceLabel(r)}</span>
                            </button>
                          )}
                        </Fragment>
                      );
                    })
                  ) : (
                    <>
                      {pickers.map(({ kind, label, Icon }) => (
                        <button key={kind} type="button" onClick={() => void addFiles(kind)} className={row}>
                          <Icon className="size-4 text-muted-foreground" aria-hidden />
                          {t(copy[label])}
                        </button>
                      ))}
                      {inApp && (
                        <button type="button" onClick={openWhatsApp} className={row}>
                          <MessageCircleIcon className="size-4 text-muted-foreground" aria-hidden />
                          {t(copy.attachWhatsApp)}
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
            </PopoverContent>
          </Popover>

          <div className="relative min-w-0 flex-1 self-center">
            {(spans.length > 0 || flashing) && (
              <div
                aria-hidden
                dir="auto"
                className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words px-1 py-2 text-[17px] leading-6 text-transparent"
              >
                {highlight(text, spans, flashing)}
              </div>
            )}
            {voiceDraft && !busy && (
              <>
                {/* In flow, invisible: it gives the box the height of the text plus the draft (up to six lines). */}
                <div aria-hidden dir="auto" className="pointer-events-none invisible max-h-[168px] overflow-hidden whitespace-pre-wrap break-words px-1 py-2 text-[17px] leading-6">
                  {text}
                  {text.trim() ? " " : ""}
                  {voiceDraft}
                </div>
                <div
                  aria-hidden
                  dir="auto"
                  className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words px-1 py-2 text-[17px] leading-6 text-transparent"
                >
                  {text}
                  <span className="text-muted-foreground/60">{text.trim() ? " " : ""}{voiceDraft}</span>
                </div>
              </>
            )}
            {ghostShown && (
              <div
                aria-hidden
                dir="auto"
                className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words px-1 py-2 text-[17px] leading-6 text-transparent"
              >
                {text}
                {ghostShown.hint ? (
                  // The hint's language follows the typed text, not the screen: isolated, so it reads in its own direction.
                  <span className="text-muted-foreground/60">
                    {ghostShown.text.match(/^\s*/)?.[0]}
                    <bdi dir={hasArabic(ghostShown.text) ? "rtl" : "ltr"}>{ghostShown.text.trimStart()}</bdi>
                  </span>
                ) : (
                  <span className="text-muted-foreground/60">{ghostShown.text}</span>
                )}
              </div>
            )}
            <textarea
              ref={ref}
              value={text}
              onChange={(e) => {
                const next = e.target.value;
                let out = next;
                let at = e.target.selectionStart;
                // Autocorrect on a word boundary (a space or punctuation just typed). Not mid-IME, not a paste.
                const sp = spellRef.current;
                const fix = sp?.vocab && !(e.nativeEvent as InputEvent).isComposing ? liveFix(textRef.current, next, at, sp.vocab, sp.known, sp.rejected) : null;
                applied.current = fix ? fix.applied : null;
                setFlash(null);
                if (fix) {
                  out = fix.text;
                  at = fix.caret;
                  pendingCaret.current = at;
                  setFlash([fix.fix.start, fix.fix.end]);
                  if (flashTimer.current) clearTimeout(flashTimer.current);
                  flashTimer.current = setTimeout(() => setFlash(null), 300);
                }
                setText(out);
                setCaret(at);
                setRefineError(false);
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              onKeyDown={(e) => {
                const undo = beforeRefine.current;
                if (e.key === "z" && (e.metaKey || e.ctrlKey) && !e.shiftKey && undo && text === undo.after) {
                  e.preventDefault();
                  beforeRefine.current = null;
                  setWritten(undo.before);
                  return;
                }
                // Mid-composition (IME) every key belongs to the input method.
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                // Backspace right after an autocorrect puts the original word back, and the pair is not offered again.
                if (e.key === "Backspace" && !e.metaKey && !e.ctrlKey && !e.altKey && e.currentTarget.selectionStart === e.currentTarget.selectionEnd) {
                  const back = undoFix(e.currentTarget.value, e.currentTarget.selectionStart, applied.current);
                  if (back) {
                    e.preventDefault();
                    applied.current = null;
                    spellRef.current?.rejected.add(pairKey(back.from, back.to));
                    spellRef.current?.rejected.add(pairKey(back.from.toLowerCase(), back.to.toLowerCase()));
                    void recordReject(back.from, back.to, "typed");
                    pendingCaret.current = back.caret;
                    setFlash(null);
                    setText(back.text);
                    setCaret(back.caret);
                    return;
                  }
                }
                if (slashOpen) {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    const n = slashItems.length;
                    setSlashIdx((slashAt + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
                    return;
                  }
                  // A command typed out in full ("/model") is sent by Enter, so a bare /model shows the current choice; Tab still picks.
                  // The same for "/model " with nothing after it and no row chosen: Enter must not pick the first row by accident.
                  const bare = !!menu && (menu.exact || (menu.kind === "argument" && !menu.fragment.trim() && slashAt === 0));
                  if ((e.key === "Enter" && !bare) || (e.key === "Tab" && !e.shiftKey)) {
                    e.preventDefault();
                    void pickSlash(slashItems[slashAt]!);
                    return;
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    setSlashOff(slashKey);
                    return;
                  }
                }
                if (nextShown && next && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
                  const el = e.currentTarget;
                  if (takesSuggestion(e.key, hasArabic(next)) && el.selectionStart === el.selectionEnd) {
                    e.preventDefault();
                    const full = text + nextShown;
                    applied.current = null;
                    pendingCaret.current = full.length;
                    setText(full);
                    setCaret(full.length);
                    onNextUsed?.();
                    return;
                  }
                  if (e.key === "Escape" && !settings?.open) {
                    e.preventDefault();
                    e.stopPropagation();
                    setNextOff(next);
                    return;
                  }
                }
                if (composedShown && e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
                  e.preventDefault();
                  void draftComposed();
                  return;
                }
                if (chipShown && chipShown.kind !== "route" && e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
                  e.preventDefault();
                  void acceptChip(chipShown);
                  return;
                }
                if (ghostShown && !ghostShown.hint && e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
                  e.preventDefault();
                  const at = text + ghostShown.text;
                  setText(at);
                  setGhostText(null);
                  requestAnimationFrame(() => {
                    const el = ref.current;
                    if (!el) return;
                    el.setSelectionRange(at.length, at.length);
                    setCaret(at.length);
                  });
                  return;
                }
                if (chipShown && e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  dismissChip(chipShown);
                  return;
                }
                // The gear and send never show together, so with text in the box Escape closes the panel.
                if (settings?.open && e.key === "Escape") {
                  e.preventDefault();
                  settings.onToggle();
                  return;
                }
                // The options of the detail being asked: after every key above, so a menu, a chip or a completion keeps its own keys.
                if (intentShown && !e.metaKey && !e.ctrlKey && !e.altKey) {
                  const el = e.currentTarget;
                  if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.shiftKey && optionsOpen) {
                    // Down enters the options only from the end of the text; once inside, both arrows move.
                    const atEnd = el.selectionStart === el.selectionEnd && el.selectionEnd === el.value.length;
                    const to = optionAtShown !== null || (e.key === "ArrowDown" && atEnd) ? moveHighlight(optionAtShown, optionsShown.length, e.key) : undefined;
                    if (to !== undefined) {
                      e.preventDefault();
                      setOptionAt(to);
                      return;
                    }
                  }
                  // Enter picks a highlighted row and nothing else: with no row highlighted it sends.
                  if (e.key === "Enter" && !e.shiftKey && optionAtShown !== null) {
                    e.preventDefault();
                    pickOption(optionAtShown);
                    return;
                  }
                  // Tab picks the highlighted row, else the first, when no chip and no completion is on offer.
                  if (e.key === "Tab" && !e.shiftKey && optionsOpen && !chipShown && !(ghostShown && !ghostShown.hint)) {
                    e.preventDefault();
                    pickOption(optionAtShown ?? 0);
                    return;
                  }
                  // After the chip's own Escape: the detail is passed over.
                  if (e.key === "Escape" && (optionsOpen || ghostShown?.hint)) {
                    e.preventDefault();
                    e.stopPropagation();
                    skipSlot();
                    return;
                  }
                }
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  submit();
                }
              }}
              rows={1}
              maxLength={4000}
              autoFocus={autoFocus}
              enterKeyHint="send"
              dir={nextShown && !text ? (hasArabic(nextShown) ? "rtl" : "ltr") : "auto"}
              role="combobox"
              aria-expanded={slashOpen || optionsOpen}
              aria-controls={slashOpen ? listId : optionsOpen ? optionsId : undefined}
              aria-activedescendant={slashOpen ? slashOptionId(listId, slashAt) : optionsOpen && optionAtShown !== null ? slashOptionId(optionsId, optionAtShown) : undefined}
              aria-autocomplete="list"
              placeholder={voiceDraft ? "" : !text && nextShown ? nextShown : t(copy.placeholder)}
              aria-label={t(copy.placeholder)}
              className={cn(
                "relative block w-full resize-none bg-transparent px-1 py-2 text-[17px] leading-6 outline-none placeholder:text-muted-foreground",
                voiceDraft && !busy && "absolute inset-0 h-full",
              )}
            />
          </div>

          {!busy && (
            <span className="contents">
              <VoiceButton
                lang={lang}
                context={voice}
                polish={polish}
                onDraft={setDraftNow}
                onTranscript={(v) => {
                  dictated.current = v.trim() || dictated.current;
                  const base = textRef.current.trim();
                  const next = base ? `${base} ${v}` : v;
                  heardFull.current = next;
                  setText(next);
                }}
              />
            </span>
          )}

          {busy ? (
            <button
              type="button"
              onClick={onStop}
              aria-label={t(copy.stop)}
              title={t(copy.stop)}
              className={cn(icon, "bg-foreground text-background")}
            >
              <SquareIcon className="size-3.5 fill-current" aria-hidden />
            </button>
          ) : composedShown ? (
            <button
              type="button"
              onClick={settings?.onStart}
              aria-label={ring !== null ? t(copy.ringLabel) : t(copy.send)}
              title={ring !== null ? t(copy.ringLabel) : t(copy.send)}
              className={cn(icon, "relative bg-foreground text-background hover:bg-foreground/85")}
            >
              <ArrowUpIcon className="size-5" strokeWidth={2.5} aria-hidden />
              {ring !== null && (
                // Drawn inside the button's own box: no layout shift. The progress already moves in steps under reduced motion, so no transition.
                <svg viewBox="0 0 36 36" aria-hidden className="pointer-events-none absolute inset-0 size-full -rotate-90">
                  <circle cx="18" cy="18" r="16" fill="none" stroke="currentColor" strokeOpacity="0.85" strokeWidth="2" strokeLinecap="round" strokeDasharray={`${ring * RING_C} ${RING_C}`} />
                </svg>
              )}
            </button>
          ) : settings?.available && !hasText ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={settings.onToggle}
              aria-label={t(copy.settings)}
              title={t(copy.settings)}
              aria-expanded={settings.open}
              className={cn(icon, "bg-foreground text-background hover:bg-foreground/85")}
            >
              <SettingsIcon className="size-5" aria-hidden />
            </button>
          ) : (
            <button
              type="submit"
              aria-label={t(copy.send)}
              title={t(copy.send)}
              disabled={!hasText}
              className={cn(
                icon,
                "bg-foreground text-background hover:bg-foreground/85 disabled:bg-foreground/15 disabled:text-background",
              )}
            >
              <ArrowUpIcon className="size-5" strokeWidth={2.5} aria-hidden />
            </button>
          )}
        </div>
        {settings?.panel && (
          <div
            aria-hidden={!settings.open}
            inert={!settings.open}
            className="grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none"
            style={{ gridTemplateRows: settings.open ? "1fr" : "0fr", opacity: settings.open ? 1 : 0 }}
          >
            <div className="min-h-0 overflow-hidden">{settings.panel}</div>
          </div>
        )}
      </form>
      {pickerOpen && modelPicker?.({ onClose: closePicker, placement: menuPlacement })}
      {!pickerOpen && (slashOpen || noteShown) && (
        <SlashMenu
          entries={slashItems}
          index={slashAt}
          isAr={isAr}
          listId={listId}
          onPick={(e) => void pickSlash(e, true)}
          onHover={setSlashIdx}
          menuLabel={menu?.kind === "mention" ? mentionCopy.label : undefined}
          placement={menuPlacement}
          query={menu?.fragment ?? ""}
        />
      )}
      </div>
    </>
  );
}

/** The text with each span underlined and the fixed word flashing, the rest unchanged: it mirrors the textarea under it. */
function highlight(text: string, spans: [number, number][], flash: [number, number] | null) {
  return (
    <Fragment>
      {segments(text, spans, flash).map((p, i) =>
        p.line || p.flash ? (
          <span
            key={i}
            className={cn(
              p.line && "underline decoration-foreground/30 decoration-1 underline-offset-4",
              p.flash && "rounded-sm bg-foreground/10 transition-colors",
            )}
          >
            {p.text}
          </span>
        ) : (
          p.text
        ),
      )}
    </Fragment>
  );
}
