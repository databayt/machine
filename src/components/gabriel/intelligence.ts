import type { TaskSpec } from "../gate/types.ts"

/**
 * The identity that initiated the work.
 */
export interface Actor {
  id: string
  role: string
  authority: Authority
}

/**
 * Authority level for the actor.
 */
export type Authority = "user" | "system" | "delegate"

/**
 * Work status.
 */
export type WorkStatus = "draft" | "proposed" | "accepted" | "rejected"

/**
 * Data classification.
 */
export type ContextClassification = "public" | "internal" | "private" | "sensitive"

/**
 * A common representation of work entering Machine, regardless of its origin.
 * Evolved from TaskSpec but broader in scope.
 */
export interface WorkIntent {
  /** Stable versioned identifier for the intent schema. */
  version: 1
  /** Unique ID for this specific intent. */
  id: string
  /** Where this work came from: "chat", "voice", "issue", "loop", "webhook", etc. */
  origin: "chat" | "voice" | "terminal" | "issue" | "loop" | "integration"
  /** The specific source ID (e.g. GitHub issue URL, Slack message ID). */
  sourceRef?: string
  /** The identity that initiated the work. */
  actor: Actor
  /** The original, uncurated input. */
  original: string
  /** Cleaned/corrected version of the input. */
  corrected?: string
  /** Structured task information if available. */
  spec?: TaskSpec
  /** The objective as interpreted or refined. */
  objective: string
  /** Status of the intent: "draft", "proposed", "accepted", "rejected". */
  status: WorkStatus
  /** Correlation ID for parent-child work relationships. */
  parentId?: string
  /** References to context used to derive this intent. */
  contextRefs: ContextReference[]
}

/**
 * A structured snapshot of the current operating situation.
 * Gabriel uses this to ground its reasoning.
 */
export interface AwarenessContext {
  /** ISO timestamp of when this context was assembled. */
  ts: string
  /** Current user profile and active department context. */
  profile: AwarenessProfile
  /** The physical/digital workspace in scope. */
  workspace: AwarenessWorkspace
  /** Current active work items from GitHub. */
  activeWork: AwarenessActiveWork
  /** Environmental constraints (e.g. "on battery", "offline", "high-load"). */
  environment: Record<string, string | number | boolean>
  /** Recent events or session history highlights. */
  recentEvents: string[]
}

/**
 * Identifies a piece of information used for context, its source, and authority.
 */
export interface ContextReference {
  id: string
  /** The kind of information: "code", "issue", "config", "crm", "ledger", etc. */
  kind: string
  /** The specific source identifier. */
  source: string
  /** How authoritative this information is. */
  authority: Authority
  /** Why this was included in the context. */
  reason: string
  /** Data classification: "public", "private", "internal", "sensitive". */
  classification: ContextClassification
  /** Freshness check. */
  ts: string
}

/**
 * Current user profile and active department context.
 */
export interface AwarenessProfile {
  login: string
  dept: string
  sub?: string
  mandate?: string
}

/**
 * The physical/digital workspace in scope.
 */
export interface AwarenessWorkspace {
  repo?: string
  block?: string
  branch?: string
  path?: string
}

/**
 * Current active work items from GitHub.
 */
export interface AwarenessActiveWork {
  issue?: string
  parentIssue?: string
  status?: string
}

/**
 * A structured snapshot of the current operating situation.
 * Gabriel uses this to ground its reasoning.
 */
export interface AwarenessContext {
  /** ISO timestamp of when this context was assembled. */
  ts: string
  /** Current user profile and active department context. */
  profile: AwarenessProfile
  /** The physical/digital workspace in scope. */
  workspace: AwarenessWorkspace
  /** Current active work items from GitHub. */
  activeWork: AwarenessActiveWork
  /** Environmental constraints (e.g. "on battery", "offline", "high-load"). */
  environment: Record<string, string | number | boolean>
  /** Recent events or session history highlights. */
  recentEvents: string[]
}

/**
 * Identifies a piece of information used for context, its source, and authority.
 */
export interface ContextReference {
  id: string
  /** The kind of information: "code", "issue", "config", "crm", "ledger", etc. */
  kind: string
  /** The specific source identifier. */
  source: string
  /** How authoritative this information is. */
  authority: Authority
  /** Why this was included in the context. */
  reason: string
  /** Data classification: "public", "private", "internal", "sensitive". */
  classification: ContextClassification
  /** Freshness check. */
  ts: string
}

/**
 * Generic request to an intelligence provider (model).
 */
export interface IntelligenceRequest {
  id: string
  /** The interpreted intention. */
  intent: WorkIntent
  /** The assembled context. */
  context: AwarenessContext
  /** Specific instruction or prompt for the model. */
  prompt: string
  /** Desired output schema or type. */
  expect: "plan" | "answer" | "refinement" | "decision"
  /** Routing preferences for models. */
  preferences?: {
    model?: string
    effort?: "low" | "medium" | "high"
    localOnly?: boolean
  }
}

/**
 * Generic response from an intelligence provider.
 */
export interface IntelligenceResponse {
  requestId: string
  /** The model used to generate the response. */
  model: string
  /** The main output. */
  content: string
  /** Structured output matching the `expect` field of the request. */
  structured?: any
  /** Confidence score 0-1. */
  confidence: number
  /** Explanation of the reasoning or context used. */
  explanation?: string
}
