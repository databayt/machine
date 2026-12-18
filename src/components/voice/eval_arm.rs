//! The eval's hidden comparison flags, for choosing how a single-pass decode is limited (`engine_limit.rs`):
//! `--retry-step 0.2|1.0|0.0`, `--token-cap on|off`, `--flash on|off`, `--name-fix on|off` (the lexicon's correction of names after a decode; on by default, and the prompt's fit is not part of it),
//! `--heard FILE` (what was said and what was written, clip by clip). They are taken out of the command line before the
//! ordinary flags are read, and set through statics the way `--cpu` is. The app never sets them, and without them every
//! value is the default. The report header names the arm (`engine::limit_label`).

use std::{io::Write as _, path::PathBuf, sync::OnceLock};

use crate::voice::engine::{self, Limit};

/// Where `--heard` writes what the model wrote for each clip. It holds the clips' words: keep it out of git.
static HEARD: OnceLock<PathBuf> = OnceLock::new();

/// Adds one clip to the `--heard` file, when it was asked for: its name, the model, what was said, what was written.
pub(super) fn note(clip: &str, model: &str, said: &str, wrote: &str) {
    let Some(file) = HEARD.get() else { return };
    let done = std::fs::OpenOptions::new().create(true).append(true).open(file).and_then(|mut f| writeln!(f, "{clip} [{model}]\n  - {}\n  + {}", said.trim(), wrote.trim()));
    if let Err(e) = done {
        tracing::warn!("--heard: {e}");
    }
}

/// What the hidden flags asked for; `None` leaves the default.
#[derive(Debug, Default, PartialEq)]
pub(super) struct Arm {
    retry_step: Option<f32>,
    token_cap: Option<bool>,
    flash: Option<bool>,
    name_fix: Option<bool>,
    heard: Option<PathBuf>,
}

fn on_off(flag: &str, v: &str) -> Result<bool, String> {
    match v {
        "on" => Ok(true),
        "off" => Ok(false),
        _ => Err(format!("{flag} يقبل on أو off · {flag} takes on or off")),
    }
}

fn step(v: &str) -> Result<f32, String> {
    match v {
        "0.2" => Ok(0.2),
        "1.0" | "1" => Ok(1.0),
        "0.0" | "0" => Ok(0.0),
        _ => Err("--retry-step يقبل 0.2 أو 1.0 أو 0.0 · --retry-step takes 0.2, 1.0 or 0.0".to_owned()),
    }
}

/// Takes the hidden flags out of `args`. The retry step and the token cap only reach the conversation's single-pass road,
/// so they need `--stream`; flash attention is a property of the model's context and works on any run.
///
/// # Errors
/// A bad value, a missing one, or a flag that needs `--stream`.
pub(super) fn strip(args: &[String]) -> Result<(Vec<String>, Arm), String> {
    let (mut rest, mut arm, mut it) = (Vec::new(), Arm::default(), args.iter());
    while let Some(a) = it.next() {
        let flag = a.as_str();
        if !matches!(flag, "--retry-step" | "--token-cap" | "--flash" | "--name-fix" | "--heard") {
            rest.push(a.clone());
            continue;
        }
        let v = it.next().ok_or(format!("ينقص قيمة · {flag} needs a value"))?;
        match flag {
            "--retry-step" => arm.retry_step = Some(step(v)?),
            "--token-cap" => arm.token_cap = Some(on_off(flag, v)?),
            "--heard" => arm.heard = Some(PathBuf::from(v)),
            "--name-fix" => arm.name_fix = Some(on_off(flag, v)?),
            _ => arm.flash = Some(on_off(flag, v)?),
        }
    }
    if (arm.retry_step.is_some() || arm.token_cap.is_some()) && !rest.iter().any(|a| a == "--stream") {
        return Err("--retry-step و--token-cap يحتاجان --stream · --retry-step and --token-cap need --stream".to_owned());
    }
    Ok((rest, arm))
}

impl Arm {
    /// Sets what was asked for; what was not stays the default.
    pub(super) fn apply(&self) {
        engine::set_limit(Limit { retry_step: self.retry_step.unwrap_or(Limit::DEFAULT.retry_step), tokens: self.token_cap.unwrap_or(Limit::DEFAULT.tokens) });
        if let Some(on) = self.flash {
            engine::set_flash(on);
        }
        if let Some(file) = &self.heard {
            let _ = HEARD.set(file.clone());
        }
        if let Some(on) = self.name_fix {
            crate::voice::namefix::set_enabled(on);
        }
    }
}

#[cfg(test)]
#[path = "eval_arm_test.rs"]
mod tests;
