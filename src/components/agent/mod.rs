//! agent — Kun's own tool-calling agent: the loop, the model wires, the tools, the transcript. See databayt/machine#120.
//!
//! ```text
//! cli.rs (machine --agent "…")  ─▶  run.rs  turns, concurrency, cancel, compaction
//!                                     ├─ wire/   messages.rs (Anthropic format), chat.rs (OpenAI format)
//!                                     ├─ tool.rs + tools/ (read, write, edit, glob, grep, bash, web_fetch, todo, task, ask, …)
//!                                     ├─ compact.rs   session.rs (JSONL)   events.rs (→ driver::Event)
//!                                     ├─ mcp/ (MCP client: servers' tools as mcp__server__tool)
//!                                     └─ policy/ + setup.rs (permission modes and rules, command hooks, the prompt)
//! tap/ (cargo feature `agent-tap`, dev only): a recording proxy that watches an agent CLI's wire format.
//! ```
//!
//! `drive.rs` runs it for `DriverKind::Native` jobs (`driver::run`): in-process, `OmniRoute` only. No Tauri command and no
//! picker entry yet.

pub mod cli;
pub mod compact;
pub mod drive;
pub mod events;
#[cfg(test)]
pub mod fake;
pub mod mcp;
pub mod model;
pub mod policy;
pub mod route;
pub mod run;
pub mod session;
pub mod setup;
#[cfg(feature = "agent-tap")]
pub mod tap;
pub mod tool;
pub mod tools;
pub mod wire;

#[cfg(test)]
#[path = "run_test.rs"]
mod run_tests;
#[cfg(test)]
#[path = "wire_test.rs"]
mod wire_tests;
#[cfg(test)]
#[path = "fixture_test.rs"]
mod fixture_tests;
#[cfg(test)]
#[path = "misc_test.rs"]
mod misc_tests;
#[cfg(test)]
#[path = "drive_test.rs"]
mod drive_tests;
