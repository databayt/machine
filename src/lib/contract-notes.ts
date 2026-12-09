// The contract, part: notes and brain proposals. contract.ts re-exports every name, so `@/lib/contract` is unchanged.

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
