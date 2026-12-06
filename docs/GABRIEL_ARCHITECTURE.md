# Gabriel Architecture — Context and Evolution

> **Status**: A-bis-augmenting analysis. Ready for WorkIntent contract design.

## 1. What Gabriel Is, And Is Not

### Current State: Boundary, Not Intelligence

Gabriel today is a narrow boundary to kun's planner:

- **Three commands**: `gabriel_plan` (dry run), `gabriel_open` (create issues), `gabriel_status` (track progress)
- **Pure TypeScript**: `actions.ts` wraps Rust commands for the UI
- **Pure TypeScript**: `pure.ts` — detection of multi-department plans, state labels
- **Rust core**: `rust.rs` — validation, parsing, saved plan management, script execution
- **Data types**: `types.ts` + generated (ts-rs)

**What Gabriel currently does:**
1. Receives a user ask (from chat or other entry points)
2. Calls kun's `gabriel.mjs plan --dry` which uses a model to produce steps
3. Shows a preview to the user
4. On Accept, calls `gabriel.mjs plan` (no --dry) with a steps file to open issues
5. Returns plan state and child issue status

**What Gabriel does NOT do:**
- Understand the organization as a whole
- Maintain organizational awareness
- Reason about context
- Intelligently adapt bad input
- Select the right execution drivers
- Learn from verified outcomes
- Coordinate departments without user approval

### The Goal: Organizational Intelligence

Gabriel should evolve into the intelligence that:

1. **Understands the organization**: People, departments, repos, mandates, access boundaries
2. **Interprets human intent**: Incomplete, multilingual, ambiguous input
3. **Gathers and reasons about context**: What info is needed? How fresh is it? How sensitive?
4. **Improves prompts**: crafts better instructions for downstream agents and tools
5. **Plans and orchestrates**: evaluates whether work can run directly or needs a Gabriel plan
6. **Coordinates execution**: selects capabilities according to mandate, availability, policies
7. **Learns from verified outcomes**: identifies successful models, incorrect routing, repeated issues

## 2. Architectural Boundaries

### Machine — Environment (Where Gabriel Operates)

Machine provides the interfaces, sessions, terminals, AI-agent drivers, plugins, tools, integrations, and execution capabilities.

**Active components that Gabriel coordinates:**
- Chat entry points (`src/components/chat/`)
- UI routing and context (`src/lib.rs`, feature registration)
- Task execution (`src/components/tasks/`)
- Jobs and workflows (`src/components/jobs/`)
- Profile and authentication (`src/components/auth/`)
- Settings and local state (`src/settings/`)
- Execution receipts, logs, evidence (`~/.kun/machine/prompts.jsonl`)

**Key patterns to preserve:**
- Feature-colocated Rust + TypeScript architecture
- Deterministic event-driven updates preferred over continuous model inference
- User approval gates for sensitive actions
- Data classification and access boundaries enforced in Rust

### Kun — Configuration Truth (What Gabriel Understands)

Kun describes and governs:

- Organization structure (departments, sub-departments, profiles)
- Repositories and blocks
- Vocabulary and terminology
- Department packs and formulas
- Organizational rules and constraints
- Workflows, schedules, runs, and mandates
- Roles, permissions, boundaries, and operating policies

**Existing sources of truth:**
- `~/.kun/departments/*/pack.json` — department packs with formulas, vocabulary, items, repos
- `~/.kun/categories.json` — task categories (trigger, require, deliverable, acceptance)
- `~/.kun/categories.cases.json` — test cases for each category
- `~/.kun/departments/<dept>/formulas/*.md` — department-specific prompt formulas
- `~/.kun/vocab.json` — global vocabulary and misroutes
- `~/.kun/machine/prompts.jsonl` — historical flow (ledger) for learning

**Kun is authoritative.** Gabriel must read Kun, not create an alternative model of the organization.

### Gabriel — Intelligence (The Middle Layer)

Gabriel connects organizational understanding to action:

- Reads Kun for configuration
- Reads Machine for runtime state
- Interprets human input through the Gate
- Reasoning uses optional models (local or remote)
- Proposes execution (plans, selections, context)
- Machine validates and executes

**Security invariant:** *Gabriel proposes, Machine validates.*

## 3. The Seven Stations — Working With, Not Replacing

Do not casually rename or remove existing stations. Preserve their responsibilities and sequence.

| Station | Current Responsibility | Gabriel's Expanded Role |
|---------|----------------------|------------------------|
| **Doors** | Chat, voice, terminal, scheduled jobs, integrations enter Gate | Gabriel may parse origin and contextualize work before it reaches Gate |
| **Gate** | Intent interpretation, vocabulary normalization, routing signals, task classification, organizational matching | Gabriel uses Gate; does not compete with it. May enrich with richer intent understanding |
| **Prompt** | Refines task using five-part convention (Task, Context, References, Constraints, Deliverable) | Gabriel improves prompt quality using actual organizational context; does not duplicate the pipeline |
| **Gabriel** | **This is where the evolution happens** — from planning gateway to organizational intelligence | Extend planning + orchestration intelligence: awareness, context, agent coordination, learning |
| **Department** | Applies mandate, formulas, rules, skills, agents, execution routing | Gabriel identifies correct dept; Dept itself becomes the execution engine |
| **Steps** | `TaskSpec` + `actions.ts` via drivers; inheritance, dependencies | Gabriel determines what should run directly vs through steps |
| **Ledger** | Records outcomes, decisions, receipts, feedback, learning | Gabriel uses Ledger for evidence-based learning; preserves ledger's role |

## 4. Data Flows and Contracts

### Current Flow: User → Gate → Gabriel → Model → Plan → Issues

```
chat message
  → gate/pure.ts + gate/ledger.rs
  → categorization, department scoring, formula matching
  → gabrielPlan(ask, repo)
  → kun/gabriel.mjs plan --dry
  → model generates steps
  → preview saved to ~/.kun/machine/plans/<id>.json
  → user sees preview (gabriel/plan-card.tsx)
  → Accept
  → gabrielOpen(id)
  → kun/gabriel.mjs plan (no --dry) with steps file
  → parent + child issues created
  → gabrielStatus(parent) for progress tracking
```

### Proposed Flow: Adding Organizational Intelligence

```
work entry (chat, issue, etc.)
  → workIntentAnalysis (New: WorkIntent contract)
  → Gate (existing)
  → awarenessContextCompiler (New: AwarenessContext)
  → gabrielPlanEnhanced (Extended Gabriel)
    OR directExecution (New: intelligence tells Machine "go")
  → model reasoning OR deterministic execution
  → plan OR execution route chosen
  → user approval if needed
  →ículoPlan (existing)
  OR executeTasks (existing steps mechanism)
```

### Key New Contracts Needed

#### A. WorkIntent Contract

**Location:** `src/components/gabriel/intelligence.ts:WorkIntent`

**Purpose:** Common representation of work regardless of origin.

**Fields:**
- `version`, `id` — schema and instance identifiers
- `origin` — "chat", "voice", "terminal", "issue", "loop", "integration"
- `sourceRef` — specific source ID if unique
- `actor` — who initiated (id, role, authority)
- `original`, `corrected`, `spec` — input handling
- `objective` — interpreted/cleaned objective
- `status` — draft/proposed/accepted/rejected
- `parentId` — parent-child work relationships
- `contextRefs` — context provenance (see B)

**Important:** Do not duplicate `TaskSpec` fields! WorkIntent represents the incoming intention; TaskSpec represents structured task where appropriate.

#### B. AwarenessContext Contract

**Location:** `src/components/gabriel/intelligence.ts:AwarenessContext`

**Purpose:** Deterministic snapshot of current operation.

**Fields:**
- `ts` — snapshot timestamp
- `profile` — user, department, mandate
- `workspace` — repo, block, branch, path
- `activeWork` — GitHub issues in play
- `environment` — on battery, offline, high-load
- `recentEvents` — session highlights

**Nuance:** Continuous awareness does NOT mean continuous model inference. Use event-driven updates, snapshots, indexes, cached state, and draft only invoke a model when actual reasoning is needed.

#### C. ContextReference Contract

**Location:** `src/components/gabriel/intelligence.ts:ContextReference`

**Purpose:** Traceable, auditable context provenance.

**Fields:**
- `id` — unique identifier
- `kind` — "code", "issue", "config", "crm", "ledger", "repo", "block"
- `source` — specific source ID
- `authority` — explicit, selected, inferred, provided
- `reason` — why included
- `classification` — public, internal, private, sensitive
- `ts` — freshness timestamp

**Usage:** Each context item includes its reference when constructing prompted output. This enables traceability and educational learning ("Why did Gabriel use this context?").

#### D. IntelligenceRequest Contract

**Location:** `src/components/gabriel/intelligence.ts:IntelligenceRequest`

**Purpose:** Generic request shape for model providers.

**Fields:**
- `id`, `intent`, `context`, `prompt`, `expect` — the core payload
- `preferences` — model routing (model name, effort, localOnly flag)

**Note:** This contract is model-agnostic. It does not prescribe a particular provider interface yet. That comes from the provider abstraction layer.

#### E. IntelligenceResponse Contract

**Location:** `src/components/gabriel/intelligence.ts:IntelligenceResponse`

**Purpose:** Generic response shape for model providers.

**Fields:**
- `requestId`, `model`, `content`, `structured`, `confidence`, `explanation`

## 5. Existing Sources of Evidence

Gabriel draws from these existing sources. Do not duplicate them.

| Source | Purpose | How to Use |
|--------|---------|------------|
| `~/.kun/machine/prompts.jsonl` (ledger) | Historical flow, mistyped intent, misroutes, learned patterns | Compile awareness context; analyze success/failure patterns for learning |
| `~/.kun/vocab.json` | Global vocabulary; misroutes; language preferences | Build initial awareness for language/department routing |
| `~/.kun/departments/*/pack.json` | Department formulas, vocabulary, items, repos | Branch-level awareness (dept, mandate) |
| `~/.kun/categories.json` | Task categories (trigger phrases, require info, acceptance criteria) | Intent understanding; formula selection |
| `~/.kun/gate-vocab.json` | Personal learning; custom phrases, hairballs | User-specific awareness |
| Kun's GitHub issues | Canonical work records | Source of truth for ongoing work; never duplicate in a Gabriel task DB |

## 6. Where Gabriel Does NOT Replace

** KEEP THESE AS IS:**

- TaskSpec and `tasks/actions.ts` — execution contract
- `tasks/pure.ts` — plan-breaking, dependency ordering, steps with `Acceptables` list
- Department packs and formulas — semantic formulas remain in Kun
- Gate's department scoring, vocabulary, routing — these are fundamental routing logic
- Prompt's five-part convention — it's sound, Gabriel improves the context used
- Existing task and issue creation flows — Gabriel may choose which path, but creation happens where it already lives
- Execution receipts (logs, promptheads) — keep using existing ledgers

## 7. Implementation Phases

This document is **Phase 0: Context and Contracts**.

Next phases will be defined after the contracts are vetted:

- **Phase 1:** WorkIntent + AwarenessContext contracts, compiler, tests
- **Phase 2:** Provider abstraction layer (Rust + TypeScript), local inference wiring
- **Phase 3:** Integration with Gate and existing flow
- **Phase 4:** From GitHub issue vertical slice to full execution
- **Phase 5:** Learning and evaluation hooks

## 8. Design Principles (Remember This)

1. Extend existing mechanisms before creating new abstractions
2. Gabriel is the intelligence layer, not a competing service layer
3. The seven stations remain the operational workflow
4. Kun remains the organizational configuration authority
5. GitHub remains the canonical work system where established
6. TaskSpec remains the structured task contract
7. Existing context and workspace compilers remain the source of execution context
8. Existing task, issue, receipt, and acceptance mechanisms remain the execution lifecycle
9. Deterministic logic handles deterministic decisions
10. Models are optional reasoning components, not authorities
11. Security and data classification remain enforced in Rust and trusted execution code
