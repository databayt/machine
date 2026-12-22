// chat — the bag the chat's parts pass along: each hook and function adds what it made, so the next one reads it by name.
// `Bag<n>` is what exists when the n-th part is called; the parts are in the order the one component used to run them.
import type { useChatState } from "./use-chat-state";
import type { useChatCatalog } from "./use-chat-catalog";
import type { useChatFocus } from "./use-chat-focus";
import type { useChatHome } from "./use-chat-home";
import type { useChatPrompts } from "./use-chat-prompts";
import type { useChatRun } from "./use-chat-run";
import type { useChatSend } from "./use-chat-send";
import type { useChatNew } from "./use-chat-new";
import type { useChatGear } from "./use-chat-gear";
import type { useChatVector } from "./use-chat-vector";
import type { useChatResults } from "./use-chat-results";
import type { homeOptions } from "./home-options";
import type { localTurns } from "./chat-local";
import type { chatFill } from "./chat-fill";
import type { chatOptions } from "./chat-options";
import type { chatRoute } from "./chat-route";
import type { chatStage } from "./chat-stage";
import type { chatBus } from "./chat-bus";
import type { chatCommand } from "./chat-command";
import type { chatDoor } from "./chat-door";
import type { chatSubmit } from "./chat-submit";
import type { chatStart } from "./chat-start";
import type { chatPanels } from "./chat-panels";

/** One more part's output joined to what came before. */
export const grow = <A, B>(a: A, b: B): A & B => ({ ...a, ...b });

export type Bag1 = ReturnType<typeof useChatState>;
export type Bag2 = Bag1 & ReturnType<typeof useChatCatalog>;
export type Bag3 = Bag2 & ReturnType<typeof useChatFocus>;
export type Bag4 = Bag3 & ReturnType<typeof useChatHome>;
export type Bag5 = Bag4 & ReturnType<typeof useChatPrompts>;
export type Bag6 = Bag5 & ReturnType<typeof useChatRun>;
export type Bag7 = Bag6 & ReturnType<typeof useChatSend>;
export type Bag8 = Bag7 & ReturnType<typeof useChatNew>;
export type Bag9 = Bag8 & ReturnType<typeof useChatGear>;
export type Bag10 = Bag9 & ReturnType<typeof useChatVector>;
export type Bag11 = Bag10 & ReturnType<typeof useChatResults>;
export type Bag12 = Bag11 & ReturnType<typeof homeOptions>;
export type Bag13 = Bag12 & ReturnType<typeof localTurns>;
export type Bag14 = Bag13 & ReturnType<typeof chatFill>;
export type Bag15 = Bag14 & ReturnType<typeof chatOptions>;
export type Bag16 = Bag15 & ReturnType<typeof chatRoute>;
export type Bag17 = Bag16 & ReturnType<typeof chatStage>;
export type Bag18 = Bag17 & ReturnType<typeof chatBus>;
export type Bag19 = Bag18 & ReturnType<typeof chatCommand>;
export type Bag19d = Bag19 & ReturnType<typeof chatDoor>;
export type Bag20 = Bag19d & ReturnType<typeof chatSubmit>;
export type Bag21 = Bag20 & ReturnType<typeof chatStart>;
export type Bag22 = Bag21 & ReturnType<typeof chatPanels>;
export type Bag = Bag22;
