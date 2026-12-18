//! Which command of a run was a check (a test, a lint, a build), and whether its output says it passed.

/// The commands that check work, longest first where one starts another.
const KNOWN: [&str; 22] = [
    "cargo clippy", "cargo test", "cargo build", "pnpm typecheck", "pnpm test", "pnpm build", "pnpm lint", "pnpm size", "npm run build", "npm run test",
    "npm run lint", "npm test", "playwright test", "prisma validate", "node --test", "vitest", "pytest", "ruff check", "go test", "go build", "eslint", "tsc",
];

/// Words that may stand before a command.
const RUNNERS: [&str; 7] = ["pnpm exec", "pnpm dlx", "npx", "time", "command", "bunx", "uv run"];

/// The check in one simple command: `FOO=1 npx tsc --noEmit` is `tsc`, `pnpm -s test` is `pnpm test`.
fn named(simple: &str) -> Option<&'static str> {
    let words: Vec<&str> = simple.split_whitespace().skip_while(|w| w.contains('=') && !w.starts_with('-')).filter(|w| !matches!(*w, "-s" | "--silent" | "run") && !w.starts_with('+')).collect();
    let mut text = words.join(" ");
    while let Some(rest) = RUNNERS.iter().find_map(|r| text.strip_prefix(r).and_then(|t| t.strip_prefix(' '))) {
        text = rest.trim_start_matches("-y ").to_owned();
    }
    let npm = text.strip_prefix("npm ").map(|t| format!("npm run {t}"));
    KNOWN.into_iter().find(|k| [Some(&text), npm.as_ref()].into_iter().flatten().any(|t| t == k || t.strip_prefix(k).is_some_and(|r| r.starts_with(' '))))
}

/// The checks a command line runs, and whether its exit code speaks for all of them: after a pipe, a `;` or a line break it
/// tells only of what came last.
pub(super) fn of(command: &str) -> (Vec<&'static str>, bool) {
    let (mut found, mut exit) = (Vec::new(), true);
    for line in command.split([';', '\n']).filter(|l| !l.trim().is_empty()) {
        exit &= found.is_empty();
        for part in line.split("&&") {
            let (first, piped) = part.split_once('|').map_or((part, false), |(a, _)| (a, true));
            if let Some(name) = named(first.trim()) {
                exit &= !piped;
                if !found.contains(&name) {
                    found.push(name);
                }
            }
        }
    }
    (found, exit)
}

/// The number right before `word` anywhere in `text` (`3 failed`), the largest one.
fn count(text: &str, word: &str) -> Option<u32> {
    text.match_indices(word).filter_map(|(i, _)| text[..i].trim_end().rsplit(|c: char| !c.is_ascii_digit()).next()?.parse().ok()).max()
}

/// The number right after `mark`, in its last appearance.
fn after(text: &str, mark: &str) -> Option<u32> {
    text.rsplit_once(mark)?.1.split_whitespace().next()?.parse().ok()
}

/// What a check's own output says: failed, passed, or nothing either way. Only the marks of that very tool count: the same
/// command may print a log of something else. Pure.
pub(super) fn verdict(name: &str, output: &str) -> Option<bool> {
    let has = |marks: &[&str]| marks.iter().any(|m| output.contains(m));
    if name.starts_with("cargo") {
        let bad = has(&["error: could not compile", "test result: FAILED", "error[E"]);
        return bad.then_some(false).or_else(|| has(&["test result: ok", "Finished `"]).then_some(true));
    }
    if name == "tsc" || name == "pnpm typecheck" {
        return has(&["error TS"]).then_some(false);
    }
    if name.contains("build") {
        return has(&["Failed to compile", "Build error", "error TS"]).then_some(false).or_else(|| has(&["Compiled successfully"]).then_some(true));
    }
    if let Some(n) = after(output, "ℹ fail ").or_else(|| after(output, "# fail ")) {
        return Some(n == 0);
    }
    if name == "node --test" || !(name.contains("test") || name == "ruff check") {
        return None;
    }
    if count(output, "failed").is_some_and(|n| n > 0) {
        return Some(false);
    }
    (has(&["All checks passed"]) || count(output, "passed").is_some_and(|n| n > 0)).then_some(true)
}

/// A hook or the person refused the command, so nothing ran.
pub(super) fn refused(output: &str) -> bool {
    let head: String = output.chars().take(120).collect();
    head.contains("hook error") || head.contains("doesn't want to proceed") || head.contains("Permission to use")
}
