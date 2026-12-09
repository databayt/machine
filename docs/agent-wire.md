# The agent wire — what Claude Code sends and reads

Written for databayt/machine#120 from three recorded exchanges (`src/components/agent/fixtures/tap/`).
They were captured with the dev-only tap (`machine --agent-tap`, cargo feature `agent-tap`) sitting between
`claude` 2.1.340 and OmniRoute's free `code` model, with a placeholder token. No Anthropic API and no
subscription token was involved. The tap keeps the shape and drops the words: every `system` text and every
tool `description` in the fixtures is a length marker, and the CLI's own injected text (the
`<system-reminder>` block, the `system`-role message) is a length marker too. Tool names and
`input_schema` stay, because those are the contract Kun's own tools mirror. Everything below is in our words.

## One request

`POST /v1/messages?beta=true`, streamed. The body is one JSON object. Top-level fields seen:

| Field | What it carried |
|---|---|
| `model` | the model name the gateway understands (`code`) |
| `max_tokens` | a large cap, 32000 |
| `stream` | `true` |
| `system` | an array of text blocks (three of them) |
| `tools` | an array of tool definitions |
| `messages` | the conversation |
| `thinking` | `{type: "adaptive", display: "updates"}` |
| `output_config` | `{effort: "high"}` |
| `context_management` | an `edits` list asking the server to drop old thinking |
| `metadata` | one opaque user id |

Nothing like `temperature`, `tool_choice` or `stop_sequences` was set.

### System

Three text blocks: a short identity line, a second short block, and a long block of working rules. The
second and third carry a cache breakpoint (`cache_control: {type: "ephemeral"}`); the first does not.

### Tools

Each entry is `{name, description, input_schema}`. `input_schema` is a full JSON Schema object
(`$schema` 2020-12, `additionalProperties: false`, a `properties` map with a description on every property,
a `required` list). One entry had `defer_loading: true` and an empty schema: a placeholder for tools the
model may fetch later through a search tool. No tool carried a cache breakpoint. The names seen were
`Agent, Bash, Edit, ListAgents, Read, ReportFindings, ScheduleWakeup, Skill, ToolSearch, Workflow, Write`.
In the file tools the path argument is `file_path` (absolute); `Edit` takes `old_string`, `new_string`,
`replace_all`; `Bash` takes `command` and an optional `description`.

### Messages

A list of `{role, content}`. `content` is a string or an array of blocks.

- The first user message held two text blocks: an injected context block, then the person's prompt.
- Right after it, a message with the unusual role `system` and a string body (environment facts). A plain
  Anthropic endpoint does not take that role; this gateway tolerated it. Kun's own wires never send it.
- An assistant turn is an array: optional `thinking` blocks (`{type, thinking, signature}`; the signature
  was an empty string from this free model), then `text`, then one or more `tool_use` blocks
  (`{type, id, name, input}`, `input` an object).
- The next user message answers them: one `tool_result` block per call,
  `{type: "tool_result", tool_use_id, content}`, in the order the calls were made, all in one message.
  `content` was a plain string here; an array of text and image blocks is also valid. `is_error: true`
  marks a failed call.
- Read results were numbered lines (`1<tab>text`); an edit answered with a one-line confirmation.

### Cache breakpoints

Two on `system` (blocks 2 and 3), and one on the last block of the newest message (the latest
`tool_result`). The CLI moves the last one forward every turn. The tool list is left unmarked.

### Headers seen (names only)

Sent: `accept`, `accept-encoding`, `anthropic-beta`, `anthropic-dangerous-direct-browser-access`,
`anthropic-version`, `connection`, `content-length`, `content-type`, `host`, `user-agent`, `x-app`,
and the SDK's `x-stainless-*` set (arch, lang, os, package-version, retry-count, runtime,
runtime-version, timeout). Dropped by the tap before saving: `authorization` and a session-id header.
`anthropic-version` was `2023-06-01`. `anthropic-beta` is a comma list of feature flags (tool use,
interleaved thinking, context management, effort, deferred tools).

## The answer: a stream of events

Server-Sent Events, `content-type: text/event-stream`. Each event is an `event:` line, a `data:` line holding
JSON with a `type`, and a blank line. Order seen, always:

1. `ping` events (the gateway sent two up front, and more in the middle of a long answer).
2. `message_start`: a `message` shell with empty `content` and `usage` all zeros.
3. For each block, in index order: `content_block_start` (`index`, `content_block` with its type),
   then any number of `content_block_delta`, then `content_block_stop`.
4. `message_delta`: `delta.stop_reason`, plus the real `usage` (`input_tokens`, `output_tokens`,
   `cache_read_input_tokens`, and some gateway extras). On this gateway the counts arrive here, not in
   `message_start`.
5. `message_stop`.

Block types and their deltas:

| Block | Start carries | Delta types |
|---|---|---|
| `text` | `text: ""` | `text_delta` {text} |
| `thinking` | `thinking: ""` | `thinking_delta` {thinking}, then `signature_delta` {signature} on signing models |
| `tool_use` | `id`, `name`, `input: {}` | `input_json_delta` {partial_json}: fragments of one JSON object, joined and parsed at `content_block_stop` |

Fragments split anywhere, even inside a key or a multi-byte character, and a call with no arguments streams
no fragment at all (the input is then `{}`). An `error` event may appear in place of the rest
(`{type: "error", error: {type, message}}`); `overloaded_error` is the one worth retrying.

### Stop reasons

`tool_use` (run the calls and continue), `end_turn` (done). The API also defines `max_tokens`,
`stop_sequence` and `refusal`; a `max_tokens` stop can cut a tool call's JSON in half, so the loop
must not trust a tool input it cannot parse.

## The loop this implies

send → read the stream → collect the assistant message → if it holds `tool_use` blocks, run them and append
exactly one user message with one `tool_result` per call, in call order → send again. Read-only tools may run
together; anything that changes state runs one at a time. Kun's loop (`src/components/agent/run.rs`) follows
this and keeps one rule on every exit path (cancel, deny, bad JSON, turn limit): no `tool_use` is left without
its `tool_result`.

## Where Kun differs on purpose

- Own system prompt and tool descriptions, written fresh.
- `tool_result.content` is always an array of blocks (text and images), never a bare string.
- Thinking blocks without a signature are not replayed on the Anthropic-format wire.
- The OpenAI chat wire maps each `tool_result` to a `role: "tool"` message and puts tool images in a
  following user message.
