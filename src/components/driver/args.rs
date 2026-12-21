use super::{
    DriverError, DriverKind, Job,
    config::{EXTRA_FLAGS, MAX_EXTRA_ARGS, MAX_PROMPT_BYTES, PROSE_FLAG, PROSE_MAX, PROTECTED_ENV, SWITCHES},
};

/// A model id the person or a CLI's own list may name: 1 to 128 characters of `[A-Za-z0-9._:/@#-]`, never
/// starting with `-` (it would read as a flag), never Fable (kun rule: it bills usage credits unattended).
#[must_use]
pub fn valid_model_id(m: &str) -> bool {
    (1..=128).contains(&m.len())
        && !m.starts_with('-')
        && !m.to_ascii_lowercase().contains("fable")
        && m.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | ':' | '/' | '@' | '#' | '-'))
}

/// An effort level as a CLI takes it: a short lowercase word (`low`, `high`, `xhigh`, `max`…). Whether a
/// driver supports it is [`args_for`]'s business; an odd one is dropped there, never an error.
#[must_use]
pub fn valid_effort(e: &str) -> bool {
    (1..=12).contains(&e.len()) && e.chars().all(|c| c.is_ascii_lowercase())
}

/// The value of `flag` in `[flag, value, …]` extras (the last one wins).
fn pair_value<'a>(extras: &'a [String], flag: &str) -> Option<&'a str> {
    extras.as_chunks::<2>().0.iter().rev().find(|p| p[0] == flag).map(|p| p[1].as_str())
}

/// Extra flags are `--add-dir <dir>` / `--settings <file>` pairs and only for claude-like drivers. The
/// other agents take a `--model <id>` and an `--effort <level>` (mapped in [`args_for`]) and nothing else;
/// the environment may not touch the variables that decide which binary or config runs.
pub(crate) fn validate_extras(job: &Job) -> Result<(), DriverError> {
    // Fable bills usage credits with no consent prompt and never runs unattended (kun rule),
    // so a model string naming it is refused for every driver, wherever it hides.
    let fable = |a: &String| a.to_ascii_lowercase().contains("fable");
    if job.extra_args.iter().any(fable) || job.env.iter().any(|(k, v)| fable(k) || fable(v)) {
        return Err(DriverError::Invalid("model"));
    }
    if !job.extra_args.is_empty() {
        let tame = |a: &String| a.len() <= 4096 && !a.chars().any(char::is_control);
        let prose = |a: &String| a.len() <= PROSE_MAX && !a.chars().any(|c| c.is_control() && c != '\n' && c != '\t');
        if job.driver == DriverKind::Web {
            return Err(DriverError::Invalid("extra args are claude-only"));
        }
        if job.extra_args.len() > MAX_EXTRA_ARGS
            || !job.extra_args.len().is_multiple_of(2)
            || !job.extra_args.as_chunks::<2>().0.iter().all(|[flag, value]| tame(flag) && (tame(value) || (flag == PROSE_FLAG && prose(value))) && (!SWITCHES.contains(&flag.as_str()) || value == "on"))
        {
            return Err(DriverError::Invalid("extra args"));
        }
        for pair in job.extra_args.as_chunks::<2>().0 {
            let ok = if job.driver.claude_like() {
                EXTRA_FLAGS.contains(&pair[0].as_str()) && !pair[1].is_empty() && !pair[1].starts_with('-')
            } else {
                // The other agents: a model and an effort, once each, nothing else.
                match pair[0].as_str() {
                    "--model" => valid_model_id(&pair[1]),
                    "--effort" => valid_effort(&pair[1]),
                    // Kun's own agent reads the MCP files a chat run writes, in-process.
                    "--mcp-config" => job.driver == DriverKind::Native && !pair[1].is_empty() && !pair[1].starts_with('-'),
                    _ => false,
                }
            };
            if !ok {
                return Err(DriverError::Invalid(if job.driver.claude_like() { "extra args" } else { "extra args are claude-only" }));
            }
        }
        if !job.driver.claude_like() && ["--model", "--effort"].iter().any(|f| job.extra_args.as_chunks::<2>().0.iter().filter(|p| p[0] == *f).count() > 1) {
            return Err(DriverError::Invalid("extra args"));
        }
    }
    for (name, value) in &job.env {
        let name_ok = !name.is_empty()
            && name.len() <= 64
            && name
                .chars()
                .all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || c == '_')
            && !PROTECTED_ENV.contains(&name.as_str())
            && !name.starts_with("LD_")
            && !name.starts_with("DYLD_");
        if !name_ok || value.len() > 8192 || value.contains('\0') {
            return Err(DriverError::Invalid("env"));
        }
    }
    Ok(())
}

/// The exact argv for a job. Pure, so it is unit-tested.
///
/// # Errors
/// When the prompt is empty or too large, or the session id has unsafe characters.
#[allow(clippy::too_many_lines)] // one arm per driver
pub fn args_for(job: &Job) -> Result<Vec<String>, DriverError> {
    if job.prompt.trim().is_empty() {
        return Err(DriverError::Invalid("empty prompt"));
    }
    if job.prompt.len() > MAX_PROMPT_BYTES {
        return Err(DriverError::Invalid("prompt too large"));
    }
    if let Some(s) = &job.session
        && !s
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(DriverError::Invalid("session id"));
    }
    validate_extras(job)?;
    // A web seat is not a process: nothing to spawn, `run` hands it to the web feature.
    if job.driver == DriverKind::Web {
        return Err(DriverError::Invalid("a web seat has no argv"));
    }
    if job.driver == DriverKind::Native {
        return Err(DriverError::Invalid("the native agent has no argv"));
    }
    // agy and hermes take the prompt as the value of their own flag, so they return early
    // (a value that starts with "-" is still read as the value, verified on both CLIs).
    match job.driver {
        // agy: `-p <prompt>` is print mode; stream-json is its NDJSON event stream.
        DriverKind::Agy => {
            let mut a: Vec<String> = ["-p", job.prompt.as_str(), "--output-format", "stream-json", "--mode", if job.permission_mode.read_only() { "plan" } else { "auto" }]
                .map(String::from)
                .to_vec();
            for flag in ["--model", "--effort"] {
                if let Some(v) = pair_value(&job.extra_args, flag).filter(|v| flag == "--model" || valid_effort(v)) {
                    a.extend([flag.to_string(), v.to_owned()]);
                }
            }
            if let Some(s) = &job.session {
                a.extend(["--conversation".to_string(), s.clone()]);
            }
            return Ok(a);
        }
        // hermes: `--oneshot=<prompt>` prints only the final text. It is attached with `=` so
        // a prompt starting with "-" is not read as a flag. Hermes only ever starts from the
        // owner's own click, same policy as codex: oneshot auto-bypasses approvals.
        DriverKind::Hermes => {
            if job.permission_mode.read_only() {
                return Err(DriverError::Invalid("hermes has no read-only mode"));
            }
            let mut a = Vec::new();
            if let Some(s) = &job.session {
                a.extend(["--resume".to_string(), s.clone()]);
            }
            // Hermes takes a model (`-m`) and no effort: an effort is dropped.
            if let Some(m) = pair_value(&job.extra_args, "--model") {
                a.extend(["-m".to_string(), m.to_owned()]);
            }
            a.push(format!("--oneshot={}", job.prompt));
            return Ok(a);
        }
        _ => {}
    }
    let mut args: Vec<String> = match job.driver {
        DriverKind::Claude | DriverKind::Free => {
            let mut a: Vec<String> = [
                "-p",
                "--output-format",
                "stream-json",
                "--verbose",
                "--include-partial-messages",
                "--permission-mode",
                job.permission_mode.flag(),
            ]
            .into_iter()
            .map(String::from)
            .collect();
            let over_the_pipe = super::pipe::servers_file(job).is_some();
            for [flag, value] in job.extra_args.as_chunks::<2>().0 {
                if over_the_pipe && flag == super::pipe::MCP_FLAG {
                    continue;
                }
                a.push(flag.clone());
                if !SWITCHES.contains(&flag.as_str()) {
                    a.push(value.clone());
                }
            }
            if super::pipe::piped(job) {
                // The message goes in on stdin (see `pipe`).
                a.extend(["--input-format".to_string(), "stream-json".into()]);
                if let Some(s) = &job.session {
                    a.extend(["--resume".to_string(), s.clone()]);
                }
                return Ok(a);
            }
            if job.session.is_some() {
                a.push("--resume".into());
            }
            a
        }
        // Codex: workspace-write sandbox; docs discourage unattended ChatGPT-plan runs,
        // so machine only ever starts codex from the owner's own click.
        // A department's folder is not a git repo, and Codex refuses to start outside one ("Not inside a trusted
        // directory") unless told to skip that check; the sandbox still bounds what it may write.
        DriverKind::Codex => ["exec", "--json", "--skip-git-repo-check", "--sandbox", if job.permission_mode.read_only() { "read-only" } else { "workspace-write" }]
            .map(String::from)
            .to_vec(),
        // Opencode takes a model (`-m provider/model#variant`) and no effort: an effort is dropped.
        DriverKind::Opencode => {
            let mut a = vec!["run".to_string(), "--format".into(), "json".into()];
            if job.permission_mode.read_only() {
                a.extend(["--agent".to_string(), "plan".into()]);
            }
            if let Some(model) = pair_value(&job.extra_args, "--model") {
                a.extend(["-m".to_string(), model.to_owned()]);
            }
            if job.session.is_some() {
                a.push("--session".into());
            }
            a
        }
        DriverKind::Agy | DriverKind::Hermes | DriverKind::Web | DriverKind::Native => unreachable!("returned above"),
    };
    if let Some(s) = &job.session {
        match job.driver {
            DriverKind::Codex => args.extend(["resume".to_string(), s.clone()]),
            _ => args.push(s.clone()),
        }
    }
    // Codex: `-m <model>` and `-c model_reasoning_effort="<effort>"`. After `resume <id>` they are the
    // subcommand's own options (`codex exec resume --help` lists both); before the `--` either way.
    if job.driver == DriverKind::Codex {
        if let Some(m) = pair_value(&job.extra_args, "--model") {
            args.extend(["-m".to_string(), m.to_owned()]);
        }
        if let Some(e) = pair_value(&job.extra_args, "--effort").filter(|e| valid_effort(e)) {
            args.extend(["-c".to_string(), format!("model_reasoning_effort=\"{e}\"")]);
        }
    }
    // `--` ends option parsing, so a prompt that starts with "-" is never read as a flag.
    args.push("--".into());
    args.push(job.prompt.clone());
    Ok(args)
}
