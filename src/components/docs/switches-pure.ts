// docs/switches-pure — the three settings the cards of the Chat flow carry (settings/types.ts: aware, askFirst, autoStart), with no DOM
// (node --test src/components/docs/switches-pure.test.ts). A card shows the switches of its own step; saving one changes that one setting on
// the settings as they are stored now, never on a copy read earlier.
import { autoStarts } from "../settings/pure.ts"
import type { Settings } from "../settings/types.ts"
import type { Text } from "./config.ts"

export type SwitchKey = "aware" | "askFirst" | "autoStart"
export type SwitchSettings = Pick<Settings, SwitchKey>

/** All on, as the app ships them (and as an older settings file reads). */
export const SWITCH_DEFAULTS: SwitchSettings = { aware: true, askFirst: true, autoStart: true }

/** The switches of each card, by the card's English text (stations/chat-chart.ts). */
export const SWITCHES_OF: Record<string, SwitchKey[]> = {
  "The work starts": ["aware"],
  "Does a first message name a formula?": ["askFirst"],
  "Tap one, or go on": ["askFirst"],
  "Fine-tune it in the New tab": ["autoStart"],
  "The round button sends it": ["autoStart"],
}

export const switchesOf = (card: string): SwitchKey[] => SWITCHES_OF[card] ?? []

const T = (en: string, ar: string): Text => ({ en, ar })

export const SWITCH_COPY: Record<SwitchKey, { name: Text; note: Text }> = {
  aware: {
    name: T("Company context in a new chat", "سياق الشركة في المحادثة الجديدة"),
    note: T("A new Claude chat may carry the sprint, your own task and who is online. It goes to no other agent and no chat site.", "قد تحمل محادثة Claude الجديدة السبرنت ومهمتك ومن هو متصل. ولا يذهب إلى أي وكيل آخر أو موقع محادثة."),
  },
  askFirst: {
    name: T("Ask what is missing before a run", "اسأل عمّا ينقص قبل التشغيل"),
    note: T("A new chat may ask what it needs before it starts.", "قد تسأل المحادثة الجديدة عمّا تحتاجه قبل أن تبدأ."),
  },
  autoStart: {
    name: T("Start by itself when it has everything", "ابدأ وحده حين يكتمل كل شيء"),
    note: T("The New tab sends the request after a short wait. The round button always sends.", "يرسل تبويب «جديد» الطلب بعد انتظار قصير. والزر الدائري يرسل دائماً."),
  },
}

export const WHY_LOCKED: Text = T("Off while questions before a run are off: they are what makes starting by itself safe.", "متوقف ما دامت الأسئلة قبل التشغيل متوقفة، فهي ما يجعل البدء الذاتي آمناً.")

/** What a switch shows: its value, and whether it can be touched. `autoStart` follows `autoStarts()`: with `askFirst` off it shows off and is locked. */
export function stateOf(key: SwitchKey, s: SwitchSettings): { on: boolean; locked: boolean } {
  if (key === "autoStart") return { on: autoStarts(s), locked: !s.askFirst }
  return { on: s[key], locked: false }
}

/** `fresh` (the settings as stored now) with one setting changed. A locked switch cannot be turned on. */
export function withSwitch<S extends SwitchSettings>(fresh: S, key: SwitchKey, value: boolean): S {
  if (key === "autoStart" && value && !fresh.askFirst) return fresh
  return { ...fresh, [key]: value }
}

/** The three settings out of whatever was read; a field an older file lacks reads as on. */
export const switchesFrom = (s: Partial<SwitchSettings> | null | undefined): SwitchSettings => ({ aware: s?.aware ?? true, askFirst: s?.askFirst ?? true, autoStart: s?.autoStart ?? true })
