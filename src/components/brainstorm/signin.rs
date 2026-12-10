//! brainstorm — signs a seat in by itself from the Keychain (databayt/machine#136).
//!
//! The seat opens off-screen like a background ask. The page's adapter (`window.__kunWeb.loginStep`) makes one
//! move per call and says what it needs (`email`, `password`, `code`, …); this file answers from the Keychain
//! (`/usr/bin/security`, the same door `profile` uses) and from the inbox (`mail-code.sh`). The password and the
//! code live in this file's locals and in the one script that hands them to the page: they are never logged,
//! never put in an error, never returned. Two tries per seat; a CAPTCHA, a create-account page, a social-only
//! page or anything unrecognised ends it with that reason so the person signs in by hand. Never an account is created.

use std::{process::Stdio, sync::LazyLock, time::{Duration, Instant}};

use serde_json::json;
use tokio::sync::Mutex;

use super::{
    account::refresh_account,
    ask::wait_ready,
    backend::Backend,
    eval::{ensure, eval_value},
    queries::{adapters_dir, find_seat, read_adapter},
    scripts::{account_script, login_step_script, navigate_script},
    seats,
    signin_rules::{
        Ask, Budget, MAX_ATTEMPTS, MAX_STEPS, Mail, Reason, Recipe, Step, link_ok, parse_mail, recipe, restricted, step_from,
    },
    state::SeatGuard,
    types::SigninResult,
    validation::valid_seat_id,
};

/// One sign-in at a time: the Keychain prompt, the inbox and the pages stay uncrowded.
static ONE_AT_A_TIME: LazyLock<Mutex<()>> = LazyLock::new(|| Mutex::new(()));

/// How long after a move the page gets before it is asked again.
const MOVE_PAUSE: Duration = Duration::from_secs(2);
/// The emailed code is waited for this long (mail-code.sh's own `--wait` is 120 s).
const MAIL_TIMEOUT: Duration = Duration::from_secs(150);

/// A login read from the Keychain. No `Debug`, no `Clone`: it cannot be printed by accident.
struct Credential {
    account: String,
    secret: String,
}

/// Reads one Keychain entry: the account (from the attribute listing) and the password (`-w`, captured, never shown).
#[cfg(target_os = "macos")]
fn read_credential(service: &str) -> Option<Credential> {
    use std::process::Command;
    let attrs = crate::quiet::hidden(Command::new("/usr/bin/security"))
        .args(["find-generic-password", "-s", service])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()
        .filter(|o| o.status.success())?;
    let account = super::signin_rules::parse_acct(&String::from_utf8_lossy(&attrs.stdout))?;
    let out = crate::quiet::hidden(Command::new("/usr/bin/security"))
        .args(["find-generic-password", "-s", service, "-a", &account, "-w"])
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .output()
        .ok()
        .filter(|o| o.status.success())?;
    let secret = String::from_utf8(out.stdout).ok()?.trim_end_matches(['\n', '\r']).to_owned();
    (!secret.is_empty()).then_some(Credential { account, secret })
}

#[cfg(not(target_os = "macos"))]
fn read_credential(_service: &str) -> Option<Credential> {
    None
}

/// The seat's identities that are in this Mac's Keychain, in the order they are tried.
async fn load_credentials(r: &'static Recipe) -> Vec<Credential> {
    tokio::task::spawn_blocking(move || r.services.iter().filter_map(|s| read_credential(s)).collect()).await.unwrap_or_default()
}

/// Asks the inbox for the newest code or link from `sender`. `None` when nothing came.
async fn fetch_mail(r: &Recipe, account: &str) -> Option<Mail> {
    let script = crate::engine::kun_dir().join(".claude/scripts/mail-code.sh");
    let mut cmd = tokio::process::Command::new("bash");
    cmd.arg(script).args(["--from", r.sender, "--minutes", "10", "--wait", "120"]);
    if account.contains('@') {
        cmd.args(["--account", account]);
    }
    cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
    let out = tokio::time::timeout(MAIL_TIMEOUT, cmd.output()).await.ok()?.ok()?;
    if !out.status.success() {
        return None;
    }
    parse_mail(&String::from_utf8_lossy(&out.stdout), r.hosts)
}

/// How one try ended.
enum Outcome {
    Done,
    NoAccount,
    Stop(Reason),
    /// Ran out of moves, or the page never settled: worth one more try.
    Retry,
}

/// One try with one identity: asks the page what it needs and answers, until it is signed in or stops.
async fn attempt(b: &dyn Backend, id: &str, r: &Recipe, adapter: &str, cred: &Credential) -> Outcome {
    let mut budget = Budget::default();
    let mut input = json!({});
    for _ in 0..MAX_STEPS {
        let answer = eval_value(b, id, login_step_script(adapter, &input, r.hosts)).await;
        input = json!({});
        let Ok(v) = answer else {
            // The page is between documents: its callback was lost, ask again.
            tokio::time::sleep(MOVE_PAUSE).await;
            continue;
        };
        match step_from(&v) {
            Step::Done => return Outcome::Done,
            Step::NoAccount => return Outcome::NoAccount,
            Step::Stop(reason) => return Outcome::Stop(reason),
            Step::Wait => {}
            Step::Ask(ask) => {
                if !budget.take(ask) {
                    return Outcome::Stop(Reason::Rejected);
                }
                match ask {
                    Ask::Email => input = json!({ "email": cred.account }),
                    Ask::Password => input = json!({ "password": cred.secret }),
                    Ask::Code => match fetch_mail(r, &cred.account).await {
                        Some(Mail::Code(code)) => input = json!({ "code": code }),
                        Some(Mail::Link(link)) if link_ok(&link, r.hosts) => {
                            let _ = eval_value(b, id, navigate_script(&link)).await;
                        }
                        _ => return Outcome::Stop(Reason::NoCode),
                    },
                }
            }
        }
        tokio::time::sleep(MOVE_PAUSE).await;
    }
    Outcome::Retry
}

/// The page's own word on being signed in, twice, two seconds apart; then the cache file and the readiness step follow.
async fn confirm(b: &dyn Backend, id: &str, adapter: &str) -> Reason {
    let mut seen = 0_u8;
    for _ in 0..8 {
        let v = eval_value(b, id, account_script(adapter)).await.ok();
        if v.as_ref().and_then(seats::parse_account).is_some_and(|a| a.signed_in) {
            seen += 1;
            if seen >= 2 {
                refresh_account(b, id, adapter).await;
                return Reason::SignedIn;
            }
        } else {
            seen = 0;
        }
        tokio::time::sleep(MOVE_PAUSE).await;
    }
    Reason::NotSignedIn
}

/// Moves a seat back to its start page before another try.
async fn restart(b: &dyn Backend, id: &str, url: &str) {
    let _ = eval_value(b, id, navigate_script(url)).await;
    tokio::time::sleep(MOVE_PAUSE).await;
}

async fn run(b: &dyn Backend, id: &str) -> Reason {
    if !valid_seat_id(id) {
        return Reason::Unsupported;
    }
    if restricted(id) {
        return Reason::Restricted;
    }
    let Some(r) = recipe(id) else { return Reason::Unsupported };
    if !cfg!(target_os = "macos") {
        return Reason::NoKeychain;
    }
    let creds = load_credentials(r).await;
    if creds.is_empty() {
        return Reason::NoKeychain;
    }
    if !creds.iter().any(|c| c.account.contains('@')) {
        return Reason::NoEmail;
    }
    let _one = ONE_AT_A_TIME.lock().await;
    let dir = adapters_dir(&crate::engine::kun_dir());
    let Ok(seat) = find_seat(&dir, id) else { return Reason::Unsupported };
    let Some(adapter) = read_adapter(&dir, id) else { return Reason::NoAdapter };
    let Ok(_seat_guard) = SeatGuard::take(id, Instant::now()) else { return Reason::Busy };
    if ensure(b, id, None).is_err() {
        return Reason::OpenFailed;
    }
    // The adapter is in the page before the first move; a login wall is the expected end of this wait.
    let _ = wait_ready(b, id, &adapter, &seat.name).await;

    let mut who = 0_usize;
    for n in 0..MAX_ATTEMPTS {
        if n > 0 {
            restart(b, id, &seat.url).await;
        }
        match attempt(b, id, r, &adapter, &creds[who]).await {
            Outcome::Done => return confirm(b, id, &adapter).await,
            Outcome::NoAccount => {
                who += 1;
                if who >= creds.len() {
                    return Reason::NoAccount;
                }
            }
            Outcome::Stop(reason) => return reason,
            Outcome::Retry => {}
        }
    }
    Reason::Stuck
}

/// Signs `id` in from the Keychain. Never fails as a call: the result says whether it worked and, if not, why.
pub(super) async fn signin(b: &dyn Backend, id: &str) -> SigninResult {
    let reason = run(b, id).await;
    tracing::info!("web_signin {id}: {}", reason.as_str());
    SigninResult { id: id.to_owned(), ok: reason == Reason::SignedIn, reason: reason.as_str().to_owned() }
}
