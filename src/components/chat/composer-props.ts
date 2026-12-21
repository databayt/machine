import type { ReactNode } from "react";
import type { Locale } from "@/components/local/config";
import type { PlusRow } from "../gear/pure";
import type { MenuPlacement } from "./slash";
import type { Chip, SkillMatch, SlashEntry } from "./keywords";
import type { CommandName } from "./command-pure";
import type { GateSource } from "../gate/types";
import type { IntentControl, IntentHint, IntentOption, IntentView } from "../intent/types";
import type { SpellKit } from "./live-pure";
import type { QueueUi } from "./queue-rows";
import type { ModelMention } from "./model-mention-pure";

/** A brief an option writes into the box; a new object (`n`) is a new fill. */
export interface Fill {
  text: string;
  /** Focus the box with the caret at the end (a leaf was chosen). */
  focus: boolean;
  /** Then enrich it: refine gathers the references and context into the brief. */
  refine?: boolean;
  n: number;
}

/** Every prop of the composer; the box (composer.tsx) and the parts around it share this one shape. */
export interface ComposerProps {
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
  /** Messages sent while a turn runs wait here. Without it a send while a turn runs does nothing, as before. */
  queue?: QueueUi;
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
  /** The last rows of the "+" menu: the plan and the length of this chat's runs. `close` shuts the menu. */
  plusExtras?: (close: () => void) => ReactNode;
  /** A `source` row was tapped: opens the gear on the tab that draws it. Without it, source rows are hidden. */
  onOpenSource?: (source: string) => void;
  /** Live spelling: the gate dictionary, the known terms (skills, agents, repos, blocks, people) and what the text may name. */
  spell?: SpellKit;
  /** What the chat is about, for the dictation's hotwords and the edits it learns from. */
  voice?: { dept: string; repo: string; sub: string; block: string; /** A private chat: no live voice (it leaves the computer). */ private?: boolean; /** The messages on screen for a live voice conversation, read at call time; null while the chat is private. */ chat?: () => { role: "user" | "assistant"; text: string }[] | null };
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
  /** The models the "@" menu can name ("ask @opus to review"): the picker's list. Naming one never changes the chat's model. */
  mentionModels?: ModelMention[];
  /** This chat's own session id: the "@session" list leaves it out. */
  sessionId?: string | null;
  /** The prompts this chat has sent, oldest first: ArrowUp in the empty box recalls them. */
  history?: string[];
  /** The model picker a bare `/model` opens, in the menu's place; without it a bare `/model` is answered in the chat. */
  modelPicker?: (p: { onClose: () => void; placement: MenuPlacement }) => React.ReactNode;
}
