// The contract, part: health and the heartbeat. contract.ts re-exports every name, so `@/lib/contract` is unchanged.
import { z } from "zod";
import { taskIdSchema } from "./contract-tasks.ts";

// ---- health + heartbeat ---------------------------------------------------------------------------

export interface HealthItem {
  /** e.g. "driver", "catalog", "repo:hogwarts", "workspace", "disk", "kun" */
  key: string;
  ok: boolean;
  detail: string;
  /** True when the machine fixed it itself on this check. */
  healed: boolean;
}

export interface HealthReport {
  checkedAt: string;
  items: HealthItem[];
}

export interface LocalRepo {
  name: string;
  mode: "keep" | "sprint";
  branch: string;
  behind: number;
  ahead: number;
  dirty: boolean;
}

/** What a machine can lend. Every field is optional so older apps and failed reads still send. Bytes are bytes. */
export const resourcesSchema = z.object({
  cpu: z.object({ model: z.string().max(120), cores: z.number().int().min(0).max(1024) }).optional(),
  ramTotal: z.number().min(0).optional(),
  ramFree: z.number().min(0).optional(),
  gpu: z
    .array(
      z.object({
        name: z.string().max(120),
        cores: z.number().int().min(0).optional(),
        vramBytes: z.number().min(0).optional(),
      }),
    )
    .max(8)
    .optional(),
  diskFree: z.number().min(0).optional(),
  drive: z
    .object({
      installed: z.boolean(),
      account: z.string().max(120).optional(),
      usedBytes: z.number().min(0).optional(),
    })
    .optional(),
  internet: z
    .object({
      online: z.boolean(),
      latencyMs: z.number().min(0).optional(),
      mbpsDown: z.number().min(0).optional(),
      measuredAt: z.string().max(40).optional(),
    })
    .optional(),
  power: z.object({ onAc: z.boolean(), batteryPercent: z.number().min(0).max(100).optional() }).optional(),
  idleSecs: z.number().min(0).optional(),
});
export type Resources = z.infer<typeof resourcesSchema>;

/** The pool job kinds a donor may accept: fixed templates only, never a Claude run. */
export const POOL_KINDS = ["transcribe", "render", "encode"] as const;
export type PoolKind = (typeof POOL_KINDS)[number];
export const poolKindSchema = z.enum(POOL_KINDS);

/** The machine's pool opt-in: off by default; `idleMinutes` of no input before it may claim. */
export const shareSchema = z.object({
  enabled: z.boolean(),
  kinds: z.array(poolKindSchema).max(POOL_KINDS.length),
  idleMinutes: z.number().int().min(1).max(1440),
});
export type Share = z.infer<typeof shareSchema>;

/** POST /api/machine/heartbeat */
export const heartbeatSchema = z.object({
  appVersion: z.string().max(40),
  os: z.string().max(40),
  health: z.object({
    checkedAt: z.string(),
    items: z
      .array(
        z.object({
          key: z.string().max(80),
          ok: z.boolean(),
          detail: z.string().max(500),
          healed: z.boolean(),
        }),
      )
      .max(100),
  }),
  repos: z
    .array(
      z.object({
        name: z.string().max(100),
        mode: z.enum(["keep", "sprint"]),
        branch: z.string().max(200),
        behind: z.number().int().min(0),
        ahead: z.number().int().min(0),
        dirty: z.boolean(),
      }),
    )
    .max(200),
  currentTask: taskIdSchema.nullable(),
  /** How ready this computer is (`~/.claude/state/readiness.json`); absent until a first run. */
  readiness: z
    .object({
      percent: z.number().int().min(0).max(100),
      failing: z.array(z.string().max(100)).max(200),
      catalogVersion: z.union([z.string().max(40), z.number()]).nullable(),
      /** The doctor verdict (kun-ready --gate): a failing or stale (48 h) one refuses claims with `doctor`. */
      gate: z
        .object({
          /** green · orange · red; red is the only level that refuses. Omitted by older apps. */
          level: z.enum(["green", "orange", "red"]).optional(),
          pass: z.boolean(),
          failing: z.array(z.string().max(80)).max(200),
          at: z.string().max(40),
        })
        .optional(),
    })
    .optional(),
  resources: resourcesSchema.optional(),
  share: shareSchema.optional(),
});
export type Heartbeat = z.infer<typeof heartbeatSchema>;

export interface HeartbeatResponse {
  ok: true;
  serverTime: string;
  /** Unread messages waiting for this login. */
  unread: number;
}
