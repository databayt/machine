/**
 * The machine ↔ kun.databayt.org contract — one source for the server (`src/app/api/machine/*`), the
 * menu UI and the Rust `network`/`tasks` features (which mirror these shapes with serde; keep them in
 * step). Machines never talk to each other: every machine talks to kun.databayt.org and GitHub
 * (content/docs/interconnection.mdx). Every call carries `Authorization: Bearer <machine token>`; the
 * token belongs to one kun login (machines/<login>.json), and the server answers only for that login.
 *
 * A task is a GitHub issue in a databayt repo with a `dept:<department>` label, the sprint as its
 * milestone, a `P0`–`P3` priority label, and an optional kun block in its body:
 *   <!-- kun: repos=hogwarts,kun; items=skill:proposal,skill:pricing; after=hogwarts#40,#41 -->
 * Who holds a task is the `holder:<login>` label (works for people with no GitHub account); its state
 * is `status:in-progress` / `status:review`, and closed = done (only the CEO closes).
 */
import { z } from "zod";

/** The eight departments, in menu order. */
export const DEPARTMENTS = [
  "tech",
  "business",
  "sales",
  "marketing",
  "video",
  "image",
  "support",
  "rnd",
] as const;
export type Department = (typeof DEPARTMENTS)[number];

/** Sub-departments: each sits under one of the eight (the first line). An issue carries `dept:<parent>` plus `sub:<name>`; a sub lead accepts that sub only. Source: kun departments/<parent>/pack.json → subs. */
export const SUBDEPARTMENTS = {
  social: "marketing",
  copywriting: "marketing",
  campaigns: "marketing",
  analytics: "marketing",
  translation: "marketing",
  relations: "marketing",
  voiceover: "video",
  vision: "business",
  coordination: "business",
} as const satisfies Record<string, Department>;
export type SubDepartment = keyof typeof SUBDEPARTMENTS;

export const API_BASE_DEFAULT = "https://kun.databayt.org";

// ---- tasks ---------------------------------------------------------------------------------------

export type TaskStatus = "todo" | "in-progress" | "review" | "done";

/** The parsed kun block. Ids are `databayt/<repo>#<n>`; a bare `#41` means the task's own repo. */
export interface KunBlock {
  repos: string[];
  items: string[];
  after: string[];
}

export interface Task {
  /** `databayt/<repo>#<number>` */
  id: string;
  repo: string;
  number: number;
  title: string;
  url: string;
  department: Department;
  status: TaskStatus;
  /** kun login from the `holder:<login>` label, or null. */
  holder: string | null;
  priority: 0 | 1 | 2 | 3 | null;
  /** Milestone title, or null when the task is not in a sprint. */
  sprint: string | null;
  /** 0-based position in the queue: sprint → priority → `after` → age. */
  order: number;
  kun: KunBlock;
  /** The `after` ids that are still open (computed by the server). Non-empty = blocked. */
  afterOpen: string[];
  body: string;
  updatedAt: string;
}

export interface Sprint {
  title: string;
  goal: string | null;
  endsAt: string | null;
}

/** GET /api/machine/tasks?department=<d> */
export interface TasksResponse {
  sprint: Sprint | null;
  /** Tasks held by or queued for this login in the department, in queue order. */
  mine: Task[];
  /** Every open task of the department (anyone's), in queue order. */
  board: Task[];
  /** How many tasks this login holds in-progress across all departments (the WIP check). */
  inProgress: number;
  /** 1 unless the CEO set a `wip:<n>` label on the login's open task. */
  wipLimit: number;
}

export const taskIdSchema = z.string().regex(/^databayt\/[a-z0-9._-]+#\d+$/);

/** POST /api/machine/claim · /release */
export const claimSchema = z.object({ id: taskIdSchema });
/** POST /api/machine/done */
export const doneSchema = z.object({
  id: taskIdSchema,
  summary: z.string().trim().min(1).max(4000),
});

/** Claim refusals (HTTP 409 `{ error }`). */
export type ClaimError =
  | "held"
  | "wip"
  | "blocked"
  | "not-found"
  | "department"
  | "doctor"
  /** No `rate:<n>` label: work that was never priced can never score. */
  | "unrated";

export type ClaimResponse =
  { ok: true; task: Task } | { ok: false; error: ClaimError; detail?: string };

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

// ---- repos ---------------------------------------------------------------------------------------

export interface OrgRepo {
  name: string;
  description: string | null;
  private: boolean;
  defaultBranch: string;
  url: string;
  /** Departments whose packs list this repo. */
  departments: Department[];
}

/** An outside repo we reference (a pattern source, a library we learn from), with a one-line note per language. */
export interface Reference {
  /** owner/name. */
  repo: string;
  url: string;
  note: { en: string; ar: string };
}

/** GET /api/machine/repos — the org repos this login's profile may see, and the outside repos we reference. */
export interface ReposResponse {
  repos: OrgRepo[];
  /** Absent from an older kun: read it as none. */
  references?: Reference[];
}

// ---- messages ------------------------------------------------------------------------------------

export type MessageKind = "note" | "job" | "nudge";

export interface MachineMessage {
  id: string;
  from: string;
  to: string;
  kind: MessageKind;
  body: { text: string; taskId?: string };
  createdAt: string;
  readAt: string | null;
}

/** POST /api/machine/messages */
export const sendMessageSchema = z.object({
  to: z.string().regex(/^[a-z0-9-]{1,32}$/),
  kind: z.enum(["note", "job", "nudge"]),
  body: z.object({
    text: z.string().trim().min(1).max(4000),
    taskId: taskIdSchema.optional(),
  }),
});

/** GET /api/machine/messages → { messages } (unread first, newest first; marks them read). */
export interface MessagesResponse {
  messages: MachineMessage[];
}

// ---- team ----------------------------------------------------------------------------------------

export interface MachineStatus {
  login: string;
  name: string;
  os: string;
  departments: Department[];
  lastSeenAt: string | null;
  /** False when any health item failed and was not healed. */
  healthOk: boolean | null;
  currentTask: string | null;
  /** Last reported resources; null until a machine on the new app has sent a heartbeat. */
  resources: Resources | null;
  /** The pool opt-in; null = never reported (treated as not sharing). */
  share: Share | null;
  /** Seen within the last {@link ONLINE_WINDOW_MS}. */
  online: boolean;
  /** The readiness percent from its last heartbeat; null when it never reported one. */
  readinessPercent: number | null;
  /** The contributor gate (`pass` = may share its compute); null when never evaluated. */
  gate: { level?: "green" | "orange" | "red"; pass: boolean; failing: string[]; at: string } | null;
}

/** A machine counts as online when its last heartbeat is newer than this (heartbeats run every 10 min). */
export const ONLINE_WINDOW_MS = 15 * 60 * 1000;

/** GET /api/machine/team?department=<d> */
export interface TeamResponse {
  machines: MachineStatus[];
}

/** Largest file a presigned upload carries. */
export const UPLOAD_MAX_BYTES = 2 * 1024 * 1024 * 1024;

// ---- the pool (shared compute) ------------------------------------------------------------------
//
// Heavy jobs run on a teammate's idle machine. Rules: opt-in donors only (`share.enabled`), fixed
// allow-listed kinds (POOL_KINDS), never Claude runs. Files go through presigned S3 links under
// `pool/<jobId>/in/<name>` and `pool/<jobId>/out/<name>` (keys are always built by the server; the
// 7-day expiry is a bucket lifecycle rule on the `pool/` prefix). All routes need the bearer token.
//
//   POST /api/machine/pool          create (requester)  -> PoolCreateResponse (job is `uploading`; presigned PUTs for inputs)
//   POST /api/machine/pool/ready    requester PUT its inputs -> { ok } uploading -> queued (requester only)
//   GET  /api/machine/pool          list                -> PoolListResponse   (mine + the donor queue)
//   POST /api/machine/pool/claim    donor takes a job   -> PoolClaimResponse  (compare-and-swap, 2 claims max)
//   POST /api/machine/pool/progress donor heartbeat     -> PoolProgressResponse (cancelled=true: stop now)
//   POST /api/machine/pool/done     donor finished run  -> PoolDoneResponse   (ok: presigned PUTs for outputs)
//   POST /api/machine/pool/finish   donor uploaded      -> { ok } marks the job done; the requester gets a MachineMessage
//   POST /api/machine/pool/ready    requester uploaded  -> { ok } uploading -> queued (cancel if an upload fails)
//   POST /api/machine/pool/cancel   requester cancels (uploading|queued|running); donor releases a running job to the queue
//
// Only `queued` jobs can be claimed, so a donor never starts on inputs that are still uploading. An `uploading`
// job older than POOL_UPLOAD_STALE_MS is cancelled lazily. A donor whose gate fails or is stale gets `doctor`.
//
// A running job with no progress for POOL_STALE_MS goes back to the queue (lazily, on list and claim).

export const POOL_STALE_MS = 15 * 60 * 1000;
export const POOL_MAX_CLAIMS = 2;
export const POOL_GET_SECONDS = 600;
export const POOL_LOG_MAX = 4096;
/** An `uploading` job that never reached /pool/ready within this is cancelled. */
export const POOL_UPLOAD_STALE_MS = 24 * 60 * 60 * 1000;
/** A donor may return up to this many output files (or one archive). */
export const POOL_MAX_OUTPUTS = 50;

const fileSchema = z.object({
  name: z.string().trim().min(1).max(200),
  size: z.number().int().min(0).max(UPLOAD_MAX_BYTES),
  contentType: z.string().trim().min(1).max(120),
});

export const transcribeParamsSchema = z.object({
  model: z.enum(["base", "small", "medium", "large-v3"]).optional(),
  language: z.string().regex(/^[a-z]{2}$/).optional(),
  format: z.enum(["srt", "txt"]),
});
export const renderParamsSchema = z
  .object({
    engine: z.enum(["eevee", "cycles"]),
    frameStart: z.number().int().min(0).max(1_000_000),
    frameEnd: z.number().int().min(0).max(1_000_000),
    format: z.enum(["png", "mp4"]),
  })
  .refine((p) => p.frameEnd >= p.frameStart, { message: "frameEnd < frameStart" });
export const encodeParamsSchema = z.object({ preset: z.enum(["h264-web", "hevc", "proxy"]) });

export const poolParamsSchemas = {
  transcribe: transcribeParamsSchema,
  render: renderParamsSchema,
  encode: encodeParamsSchema,
} as const;

export const poolNeedsSchema = z.object({
  ramBytes: z.number().min(0).optional(),
  gpu: z.boolean().optional(),
  diskBytes: z.number().min(0).optional(),
});
export type PoolNeeds = z.infer<typeof poolNeedsSchema>;

/** POST /api/machine/pool — `params` is validated against the kind's schema above. */
export const poolCreateSchema = z
  .object({
    kind: poolKindSchema,
    params: z.record(z.string(), z.unknown()),
    target: z.string().regex(/^[a-z0-9-]{1,32}$/).optional(),
    files: z.array(fileSchema).min(1).max(10),
    needs: poolNeedsSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if (!poolParamsSchemas[v.kind].safeParse(v.params).success)
      ctx.addIssue({ code: "custom", path: ["params"], message: "invalid params for kind" });
  });
export type PoolCreate = z.infer<typeof poolCreateSchema>;

export type PoolStatus = "uploading" | "queued" | "running" | "done" | "failed" | "cancelled";

export interface PoolFile {
  name: string;
  key: string;
  size: number;
  contentType: string;
}

export interface PoolJob {
  id: string;
  kind: PoolKind;
  params: Record<string, unknown>;
  requester: string;
  target: string | null;
  donor: string | null;
  status: PoolStatus;
  inputs: PoolFile[];
  /** Done jobs only. `getUrl` is a presigned GET (10 min) and only appears in `mine`. */
  outputs: (PoolFile & { getUrl?: string })[] | null;
  needs: PoolNeeds | null;
  progress: number;
  log: string;
  claims: number;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export interface PoolUpload {
  name: string;
  key: string;
  putUrl: string;
  contentType: string;
}

export interface PoolCreateResponse {
  job: PoolJob;
  uploads: PoolUpload[];
}

export interface PoolListResponse {
  /** My jobs (requester = me), newest first, max 50. */
  mine: PoolJob[];
  /** Queued jobs I may claim: target null or me; empty unless my share is enabled. Inputs carry no links. */
  queue: PoolJob[];
}

export const poolIdSchema = z.object({ id: z.string().min(1).max(40) });

export type PoolClaimError = "not-found" | "taken" | "kind" | "target" | "share" | "needs" | "own" | "doctor";
export type PoolClaimResponse =
  | { ok: true; job: PoolJob; inputs: (PoolFile & { getUrl: string })[] }
  | { ok: false; error: PoolClaimError };

export const poolProgressSchema = z.object({
  id: z.string().min(1).max(40),
  progress: z.number().min(0).max(1),
  log: z.string().max(100_000).optional(),
});
/** `cancelled`: the job is no longer yours (cancelled, released or re-queued) — kill the run and clean up. */
export interface PoolProgressResponse {
  ok: boolean;
  cancelled: boolean;
}

export const poolDoneSchema = z.object({
  id: z.string().min(1).max(40),
  ok: z.boolean(),
  error: z.string().max(1000).optional(),
  outputs: z.array(fileSchema).max(POOL_MAX_OUTPUTS).default([]),
});
export type PoolDone = z.infer<typeof poolDoneSchema>;
export type PoolDoneResponse = { ok: true; uploads: PoolUpload[] } | { ok: false; error: string };

export const poolCancelSchema = poolIdSchema;
export const poolReadySchema = poolIdSchema;
/** POST /pool/ready: the requester says every input is PUT. 409 `{ok:false}` when it is not yours or not `uploading`. */
export type PoolReadyResponse = { ok: true } | { ok: false; error: string };

// ---- notes ---------------------------------------------------------------------------------------
// Markdown notes, synced as files. `hash` is the lowercase sha256 hex of the body's UTF-8 bytes (no
// normalisation); a tombstone (`deleted: true`) stays listed so every machine learns of a delete.
// A path is relative, `/`-separated, each segment starts and ends with a letter, digit, `_` or `-`
// (inner characters also space and `.`), no `..`, no leading dot, ends in `.md`, at most 200 chars.
// The body is at most 256 KiB (413 above). The Rust `notes` feature mirrors these with serde.

/** GET /api/machine/notes?since=<iso> lists these; `since` is omitted for everything. */
export interface NoteMeta {
  path: string;
  hash: string;
  author: string;
  department: string | null;
  updatedAt: string;
  deleted: boolean;
}

export interface NoteDoc extends NoteMeta {
  body: string;
}

/** GET /api/machine/notes?since=<iso> — keep asking while `more`. */
export interface NotesResponse {
  notes: NoteMeta[];
  now: string;
  more: boolean;
}

/** GET /api/machine/notes?path=<urlencoded> — 404 when there is no such note. */
export interface NoteResponse {
  note: NoteDoc;
}

/** POST /api/machine/notes — `baseHash` is the hash this edit was made on (null for a new note). */
export interface PutNote {
  path: string;
  body: string;
  baseHash: string | null;
  deleted?: boolean;
}

/** 200 `{ ok: true, note }`; 409 when the server holds a different version than `baseHash`. */
export interface PutNoteResponse {
  ok: true;
  note: NoteMeta;
}

// ---- brain proposals -----------------------------------------------------------------------------
// The chat may propose a new fact for the company brain (`<kun>/.claude/memory`, public on GitHub). kun keeps the
// proposal; someone who may decide accepts or rejects it, and an accepted one is applied to the repo. The Rust
// `memory` feature mirrors these with serde (`src/components/memory/mod.rs`). `slug` is kebab-case
// (`^[a-z0-9]+(-[a-z0-9]+)*$`, at most 64), `title` at most 120 characters, `body` at most 8192.

export type BrainProposalType = "user" | "feedback" | "project" | "reference";
export type BrainProposalStatus = "pending" | "accepted" | "rejected" | "applied";

export type BrainProposal = {
  id: string;
  author: string;
  department: string | null;
  slug: string;
  title: string;
  type: BrainProposalType;
  body: string;
  status: BrainProposalStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  reason: string | null;
  appliedSha: string | null;
  createdAt: string;
  /** Whether the caller may accept or reject it. */
  canDecide: boolean;
};

/** POST /api/machine/brain/proposals — 201 `{ proposal }`. */
export interface BrainProposeRequest {
  title: string;
  slug: string;
  type: BrainProposalType;
  body: string;
  department?: string;
}
export interface BrainProposalResponse {
  proposal: BrainProposal;
}

/** GET /api/machine/brain/proposals — the caller's own and those they may decide, newest first. */
export interface BrainProposalsResponse {
  proposals: BrainProposal[];
}

/** POST /api/machine/brain/decide — `{ proposal }`; 403 when the caller may not decide. */
export interface BrainDecideRequest {
  id: string;
  decision: "accept" | "reject";
  reason?: string;
}

// ---- meetings ------------------------------------------------------------------------------------

/** POST /api/machine/meet `{ uid }` (a calendar event's UID) — 503 `{ error: "meet_unconfigured" }` when kun has no LiveKit config. */
export interface MeetResponse {
  url: string;
  token: string;
  room: string;
  expiresAt: string;
}

// ---- chat front layer (Jibril on Haiku) ---------------------------------------------------------------
// POST /api/machine/front: one first message in, a placement, a split or a rewrite out. The server owns the
// department list, the prompts, the schemas and the model: the body carries only the words and a choice of
// job, so the route can never become an open proxy to the company key (D-20261207-chat-front-layer-haiku).
// Every expected failure answers 200 { ok: false, reason }, so the app has one fallback path.

export const FRONT_OPS = ["decide", "split", "brief"] as const;
export type FrontOp = (typeof FRONT_OPS)[number];
/** Longer text is refused, never cut. `split` is held to FRONT_SPLIT_TEXT_MAX: its prompt reads no more than that. */
export const FRONT_TEXT_MAX = 6000;
export const FRONT_SPLIT_TEXT_MAX = 4000;

export const frontRequestSchema = z.object({
  op: z.enum(FRONT_OPS),
  text: z
    .string()
    .min(1)
    .max(FRONT_TEXT_MAX)
    .refine((t) => t.trim().length > 0),
  dept: z.enum(DEPARTMENTS).optional(),
  /** `split` only: the repo the steps are for (default "kun"). */
  repo: z
    .string()
    .regex(/^[A-Za-z0-9._/-]{1,100}$/)
    .optional(),
});
export type FrontRequest = z.infer<typeof frontRequestSchema>;

export const FRONT_REASONS = [
  "off", // the lane is not switched on, or has no key
  "capped", // the team's month is spent (or closed by a billing error)
  "daily", // this login used its calls for the UTC day
  "secret", // the text still looks like a secret after redaction
  "too_long", // split reads at most FRONT_SPLIT_TEXT_MAX characters
  "timeout",
  "bad_reply", // not JSON, outside the schema, a refusal, cut off, or an invented number
  "model_error", // the API answered with an error, or could not be reached
  "billing", // the API says the credits or the workspace limit are gone: the month is closed
  "ledger", // the spend record could not be read or written, so no call was made
] as const;
export type FrontReason = (typeof FRONT_REASONS)[number];

export interface FrontStep {
  title: string;
  dept: Department;
  lane: "lookup" | "research" | "build" | "mechanical";
  depends_on: number[];
  acceptance: string;
  repo: string;
}
export interface FrontDecision {
  kind: "answer" | "delegate" | "split" | "unsure";
  dept: Department | null;
  route: "quick" | "do" | "plan" | null;
  reply: string;
}
export interface FrontBrief {
  task: string;
  details: string[];
  missing: string[];
}
export type FrontResponse =
  | { ok: false; reason: FrontReason }
  | { ok: true; op: "decide"; decision: FrontDecision; why: string; ms: number }
  | { ok: true; op: "split"; steps: FrontStep[]; ms: number }
  | { ok: true; op: "brief"; brief: FrontBrief; ms: number };
