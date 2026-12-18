// chat — the chat commands: the registry, what a message that starts with one means, and the small helpers the rest share.
// A command is recognised only when the message STARTS with it; any other "/word" is not a command and is sent exactly as
// before, so skills keep working. Pure: no React, no IPC (node --test src/components/chat/command.test.ts).
// To add one (say `/image`): one entry in COMMANDS, its copy in command-config.ts, one `case` in content.tsx's runCommand.
import { command as C } from "./command-config.ts"
import type { Copy } from "./config.ts"

export type CommandName = "model" | "effort" | "agent" | "free" | "paid" | "ask" | "video" | "image" | "blender" | "filmcraft" | "status" | "new" | "help"

export interface CommandDef {
  name: CommandName
  /** `none`: complete as typed; `optional`: bare form shows the current choice; `required`: a bare form explains itself. */
  arg: "none" | "optional" | "required"
  /** The argument is free text that may run over several lines (a question, a brief); otherwise only the first line counts. */
  text: boolean
  /** Offered and recognised only where this tool is installed (a `tools` action id). */
  tool?: "blender" | "filmcraft" | "image"
  usage: string
  desc: Copy
}

export const COMMANDS: readonly CommandDef[] = [
  { name: "model", arg: "optional", text: false, usage: "/model [name|auto]", desc: C.descModel },
  { name: "effort", arg: "optional", text: false, usage: "/effort [level|auto]", desc: C.descEffort },
  { name: "agent", arg: "optional", text: false, usage: "/agent [name]", desc: C.descAgent },
  { name: "free", arg: "none", text: false, usage: "/free", desc: C.descFree },
  { name: "paid", arg: "none", text: false, usage: "/paid", desc: C.descPaid },
  { name: "ask", arg: "required", text: true, usage: "/ask <target> <prompt>", desc: C.descAsk },
  { name: "video", arg: "none", text: false, usage: "/video", desc: C.descVideo },
  { name: "image", arg: "required", text: true, tool: "image", usage: "/image [gemini|chatgpt] [ratio] <description>", desc: C.descImage },
  { name: "blender", arg: "required", text: true, tool: "blender", usage: "/blender <brief>", desc: C.descBlender },
  { name: "filmcraft", arg: "required", text: true, tool: "filmcraft", usage: "/filmcraft <brief>", desc: C.descFilmcraft },
  { name: "status", arg: "none", text: false, usage: "/status", desc: C.descStatus },
  { name: "new", arg: "none", text: false, usage: "/new", desc: C.descNew },
  { name: "help", arg: "none", text: false, usage: "/help", desc: C.descHelp },
]

/** The commands that can be used here: a tool's command only when that tool is installed (null = not known yet: none). */
export const availableCommands = (tools: ReadonlySet<string> | null): CommandDef[] => COMMANDS.filter((c) => !c.tool || !!tools?.has(c.tool))

export interface ParsedCommand {
  name: CommandName
  /** The argument, trimmed. */
  arg: string
}

/**
 * The command a message starts with, or null (an unknown word, a tool that is not installed, a slash mid-sentence). A command
 * that takes no argument but has text after it is not one either: "/video make a reel" is the skill, and no words are lost.
 */
export function parseCommand(text: string, tools: ReadonlySet<string> | null): ParsedCommand | null {
  const m = /^\s*\/([A-Za-z][A-Za-z-]*)(?=\s|$)([\s\S]*)$/.exec(text)
  if (!m) return null
  const def = availableCommands(tools).find((c) => c.name === m[1]!.toLowerCase())
  if (!def) return null
  const rest = m[2]!
  if (def.arg === "none" && rest.trim()) return null
  return { name: def.name, arg: (def.text ? rest : (rest.split("\n")[0] ?? "")).trim() }
}

/** The platform check `/image` needs (the seats' picture pipeline is Mac-only): true for a macOS webview's user agent. */
export const isMacUA = (ua: string | null | undefined): boolean => /\bMacintosh\b|\bMac OS X\b/.test(ua ?? "") && !/iPhone|iPad/.test(ua ?? "")

export const IMAGE_RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4", "3:2", "2:3", "21:9"] as const
/** The picture seats, the default first. */
export const IMAGE_SEATS = ["chatgpt", "gemini"] as const

/** `/image [gemini|chatgpt] [ratio] <description>`: a seat and a ratio count only as the leading words, the rest is the description. */
export function parseImage(arg: string): { seat: string | null; ratio: string | null; prompt: string } {
  let rest = arg.trim()
  let seat: string | null = null
  let ratio: string | null = null
  for (let i = 0; i < 2; i++) {
    const m = /^(\S+)(?:\s+([\s\S]*))?$/.exec(rest)
    if (!m) break
    const w = m[1]!.toLowerCase()
    if (!seat && (IMAGE_SEATS as readonly string[]).includes(w)) seat = w
    else if (!ratio && (IMAGE_RATIOS as readonly string[]).includes(w)) ratio = w
    else break
    rest = (m[2] ?? "").trim()
  }
  return { seat, ratio, prompt: rest }
}

/** Wraps text so Arabic around it cannot flip it (model ids, names, usage lines): a left-to-right isolate. */
export const isolate = (s: string): string => `⁦${s}⁩`

/** Picks the language of a copy. */
export const t = (isAr: boolean) => (c: Copy) => (isAr ? c.ar : c.en)
