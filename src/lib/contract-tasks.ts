// The contract, part: tasks. contract.ts re-exports every name, so `@/lib/contract` is unchanged.
import { z } from "zod";
import { type Department } from "./contract-base.ts";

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
