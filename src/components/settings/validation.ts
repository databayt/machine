import { z } from "zod"

// Mirrors settings/mod.rs; Rust re-validates every save.
export const settingsSchema = z.object({
  // The machine profile (machines/<login>.json). Empty = no profile = full access.
  login: z.string().regex(/^[a-z0-9-]{0,32}$/),
  person: z
    .string()
    .trim()
    .max(80)
    .refine((s) => !/\p{Cc}/u.test(s)),
  // Empty = the machine's registry default. Rust refuses one the profile does not authorize.
  department: z.union([z.literal(""), z.string().regex(/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/).refine((s) => !s.includes(".."))]),
  // The composer's repository per department; carried through untouched by the settings form.
  repo_by_department: z.record(z.string(), z.string()),
  // Every driver the app can run as a CLI (driver/mod.rs `DriverKind`; `web` is a seat, picked in the chat, not saved here).
  driver: z.enum(["claude", "codex", "opencode", "agy", "hermes", "free"]),
  // Opt-in pickup of `run:auto` tasks (settings/mod.rs `auto_run`, serialized as autoRun).
  autoRun: z.boolean(),
  // The model route (model/mod.rs); chosen on the Model page, carried through untouched here.
  brain: z.enum(["claude", "nvidia", "openrouter", "omniroute"]),
  // Settings → Model: pinned model and the fallback policy (settings/mod.rs); edited on the Model page.
  model_policy: z.enum(["auto", "opus", "sonnet"]),
  fallback: z.enum(["auto", "ask", "off"]),
  // Settings → Model: what a chat may do without asking (settings/types.rs `permission`).
  permission: z.enum(["auto", "plan", "readonly", "manual", "acceptedits", "bypass"]),
  // The pool opt-in (settings/mod.rs `share`); the Machines page edits it. Same shape as kun's shareSchema.
  share: z.object({
    enabled: z.boolean(),
    kinds: z.array(z.enum(["transcribe", "render", "encode"])).max(3),
    idleMinutes: z.number().int().min(1).max(1440),
  }),
  // The chat's front layer (settings/mod.rs `front`); the row beside "Send to" edits it.
  front: z.enum(["haiku", "local", "both", "off"]),
  // Awareness (settings/mod.rs `aware`, `ask_first` as askFirst, `auto_start` as autoStart): the company context in a new chat's
  // prompt, questions before a run, and the New tab starting by itself. All on by default.
  aware: z.boolean(),
  askFirst: z.boolean(),
  autoStart: z.boolean(),
  // The chat door (settings/types.rs `door`): off until it is switched on.
  door: z.boolean(),
  // One request (settings/types.rs `one_request`): off until it is switched on.
  oneRequest: z.boolean(),
  // The 2B downloads by itself on app start (settings/mod.rs `local_auto`); Download and Remove change it in Rust.
  local_auto: z.boolean(),
  // The model and effort per intent lane (settings/lane_models.rs); edited on the Model page and in the Docs' chat network.
  lane_models: z.record(z.string(), z.object({ model: z.enum(["opus", "sonnet", "haiku"]).nullable(), effort: z.enum(["low", "medium", "high"]).nullable() })),
  // Server mode (settings/mod.rs `server`); the Server section edits it through its own commands.
  server: z.object({
    enabled: z.boolean(),
    minutes: z.number().int(),
    message: z.boolean(),
    takeTasks: z.boolean(),
  }),
})

export type SettingsInput = z.infer<typeof settingsSchema>
