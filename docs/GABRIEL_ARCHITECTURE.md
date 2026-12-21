# Gabriel Architecture — Context and Evolution

> **Status**: the contracts of phase 1 are in the code (machine#85). The later phases are proposals.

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

**The front layer (since 2026-12-07, machine `main` 213c59a, not yet in a released app).** Before any agent runs, a small model reads a first message that the gate left open: no department, no formula, or a loose text. Today it is Claude Haiku 5.5 on kun's server with the company key (`POST /api/machine/front`); the app side is `src/components/front/` (`flow.ts` decides, `rust.rs` calls). It decides one of four things:

- `answer`: greetings and small talk only. No agent starts.
- `delegate`: a department and a route (`quick`, `do`, `plan`). The gate's own department and formula always stand; the front layer fills only what the gate left open.
- `split`: opens the existing split card. Issues open only when a person presses Accept and run, or Open issues only. After Accept, `gabriel/runner.rs` calls `plan next` until the plan is done or stops; the chat's mode decides whether each step waits for a press. A private department is never offered a split, because its steps become public issues.
- `unsure`: the old path.

For a loose text it also writes a brief that keeps the person's own words, which replaces the Sonnet `refine`. Any failure (offline, the 12-second limit, the cap, the setting off) is the old path, so a send is never lost. When a repository is chosen, the split card asks Haiku for the steps; they pass `validateSteps` like the planner's. Without a repository, or if that fails, `gabriel.mjs plan --dry` runs as before. The front layer may read private first messages (decided 2026-12-07); the worker that does private work is unchanged. The setting is one row in Settings → General: Haiku (the default), This computer, Both or Off. The cost is $10 a month for the whole team from the plan's included credits: the server stops at $9.50 and each login has 200 calls a day. Decision and measured numbers: kun `.claude/memory/decisions/2026-12-07-chat-front-layer-haiku.md`. Gabriel still proposes and Machine still validates.

The second reader is an optional on-device model (MiniCPM5-2B, about 1.6 GB, `src/components/ondevice/`). It only decides: no brief, no split. Under This computer, nothing in this layer goes to Haiku. Under Both, the 2B is asked first and Haiku helps when it is unsure, when the message looks like several jobs, and with the brief. A computer that needs over 15 seconds, or has under about 3 GB of free memory, does not use it. Windows, Linux and the real download are not proven yet.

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
- UI routing and context (`src/components/shell/`; features register through `machine/build.rs`)
- Task execution (`src/components/tasks/`)
- Jobs and workflows (`src/components/jobs/`)
- Profile and authentication (`src/components/profile/`, `src/components/signin/`)
- Settings and local state (`src/components/settings/`)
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
- `~/kun/departments/*/pack.json` — department packs with formulas, vocabulary, items, repos
- `~/kun/departments/_shared/categories.json` — task categories (trigger, require, deliverable, acceptance)
- `~/kun/departments/<dept>/formulas/*.md` — department-specific prompt formulas
- `~/.kun/gate-vocab.json` — the learned vocabulary and misroutes of this machine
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
  → front layer (only if the gate left it open): answer, delegate, split card, or on
  → gabrielPlan(ask, repo)   (with a repo, Haiku proposes the steps first)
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
  → Gate (existing)
  → workIntent (the gate's TaskSpec as a WorkIntent)
  → awareness (AwarenessContext)
  → gabrielPlanEnhanced (Extended Gabriel)
    OR directExecution (New: intelligence tells Machine "go")
  → model reasoning OR deterministic execution
  → plan OR execution route chosen
  → user approval if needed
  → gabrielOpen (existing)
  OR executeTasks (existing steps mechanism)
```

### The contracts

They live in `src/components/gabriel/intelligence.ts` (types only, no Rust twin) and are built by `src/components/gabriel/intent-pure.ts`.

- **`WorkIntent`**: one piece of work entering Machine, whatever door it came through: `origin`, `sourceRef`, `actor`, `objective`, `status`, `parentId`, `contextRefs`. The structured task is `spec`, the gate's own `TaskSpec` (`src/components/gate/types.ts`), carried whole. `WorkIntent` never restates its fields.
- **`ContextReference`**: one fact the intent was derived from, with the gate's own words for its kind and authority (`explicit`, `selected`, `inferred`, `provided`). It never grants access to anything.
- **`AwarenessContext`**: a plain snapshot of the situation (department, repo, block, issue, health, language, target), taken from the home's context vector, with the sprint (number, goal, days left), the person's own open task, one possibly related task (`sprint-pure.ts` `matchTask`, no clear winner means none) and the department's lead and who is online. No model call.

There is no separate request or response contract for models: choosing a provider, its keys and its fallbacks is `src/components/model/`, and running an agent is `src/components/driver/`.

## 5. Existing Sources of Evidence

Gabriel draws from these existing sources. Do not duplicate them.

| Source | Purpose | How to Use |
|--------|---------|------------|
| `~/.kun/machine/prompts.jsonl` (ledger) | Historical flow, mistyped intent, misroutes, learned patterns | Compile awareness context; analyze success/failure patterns for learning |
| `~/kun/departments/*/pack.json` | Department formulas, vocabulary, items, repos | Branch-level awareness (dept, mandate) |
| `~/kun/departments/_shared/categories.json` | Task categories (trigger phrases, require info, acceptance criteria) | Intent understanding; formula selection |
| `~/.kun/gate-vocab.json` | Personal learning: corrections, phrases, misroutes | User-specific awareness |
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

Phases 1 and 3 are in the code. Phase 2 is there for the front layer only: the 2B on this computer decides when Haiku cannot be reached.

Phase 3 as built (machine#106): a new chat on Claude sends the snapshot to `chat::ask`, and `gabriel/aware.rs` writes it as at most six lines before the words. A resumed chat, another agent and a web seat get none. A private task gives its issue number, never its title, and a task with no flag counts as private. The setting `aware` turns it off.

Next phases will be defined after the contracts are vetted:

- **Phase 1:** WorkIntent + AwarenessContext contracts, compiler, tests
- **Phase 2:** local inference as one more route of `brain/`, not a second provider layer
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
