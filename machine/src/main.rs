// Hide the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `Kun --mcp computer`: the MCP stdio proxy an agent spawns. No window, no tray, no logging on stdout.
    let mut mcp = std::env::args().skip(1);
    if mcp.next().as_deref() == Some("--mcp") && mcp.next().as_deref() == Some("computer") {
        machine_lib::computer::run_stdio();
    }
    // `Kun --mcp memory`: the memory store as an MCP stdio server (src/components/memory/mcp.rs).
    let mut mem = std::env::args().skip(1);
    if mem.next().as_deref() == Some("--mcp") && mem.next().as_deref() == Some("memory") {
        machine_lib::memory::run_stdio();
    }
    // `Kun --mcp secret`: the private secret card as an MCP stdio server (src/components/secret/mod.rs).
    let mut sec = std::env::args().skip(1);
    if sec.next().as_deref() == Some("--mcp") && sec.next().as_deref() == Some("secret") {
        machine_lib::secret::run_stdio();
    }
    // `Kun --mcp peers`: the sessions that see each other, as an MCP stdio server (src/components/peers/mod.rs).
    let mut peers = std::env::args().skip(1);
    if peers.next().as_deref() == Some("--mcp") && peers.next().as_deref() == Some("peers") {
        machine_lib::peers::run_stdio();
    }
    // `Kun --mcp permit`: Claude Code's permission questions, answered in the chat (src/components/permit/mod.rs).
    let mut permit = std::env::args().skip(1);
    if permit.next().as_deref() == Some("--mcp") && permit.next().as_deref() == Some("permit") {
        machine_lib::permit::run_stdio();
    }
    // `Kun --agent "<prompt>"` / `--agent-tap`: the native agent's headless entries (src/components/agent/cli.rs).
    let argv: Vec<String> = std::env::args().skip(1).collect();
    if let Some(code) = machine_lib::agent::cli::main(&argv) {
        std::process::exit(code);
    }
    // `Kun --dive-check`: can this Mac do what computer use needs (src/components/dive/check_macos.rs).
    #[cfg(target_os = "macos")]
    if argv.first().is_some_and(|a| a == "--dive-check") {
        std::process::exit(machine_lib::dive::check());
    }
    // `Kun --voice-eval [DIR]`: the speech scorecard, and `--latency` for the turn log (src/components/voice/EVAL.md).
    if let Some(code) = machine_lib::voice::eval::main(&argv) {
        std::process::exit(code);
    }
    // `Kun --reports-tick`: one report-judge tick with no window and no app (src/components/reports/cli.rs).
    if let Some(code) = machine_lib::reports::cli::main(&argv) {
        std::process::exit(code);
    }
    machine_lib::run();
}
