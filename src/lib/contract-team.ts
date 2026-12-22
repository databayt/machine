// The contract, part: repos, messages and the team. contract.ts re-exports every name, so `@/lib/contract` is unchanged.
import { z } from "zod";
import { type Department } from "./contract-base.ts";
import { type Resources, type Share } from "./contract-heartbeat.ts";
import { taskIdSchema } from "./contract-tasks.ts";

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
  /** The shelf it stands on; absent from an older kun. A shelf this app does not know is shown last. */
  group?: string;
}

/** An outside product or model with its own page and no repo; a link only. */
export interface ReferenceProduct {
  name: string;
  /** https. */
  url: string;
  note: { en: string; ar: string };
  group?: string;
}

/** GET /api/machine/repos — the org repos this login's profile may see, and the outside repos we reference. */
export interface ReposResponse {
  repos: OrgRepo[];
  /** Absent from an older kun: read it as none. */
  references?: Reference[];
  /** Kept apart from `references`, whose rows are all "owner/name". Absent from an older kun. */
  products?: ReferenceProduct[];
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
