//! brainstorm — the pure parts of the automatic seat sign-in (`signin.rs` drives the page and the Keychain).
//! Nothing here touches a secret, a page or the disk.

use serde_json::Value;

/// The Keychain entry of the primary identity (a hotmail login).
pub(super) const PRIMARY: &str = "databayt-primary";
/// The Keychain entry tried when the site says the primary account does not exist (a gmail login).
pub(super) const SECONDARY: &str = "databayt-secondary";
/// Google closed this account (12-04): no retry, no workaround.
pub(super) const RESTRICTED: [&str; 3] = ["gemini", "nanobanana", "veo"];
/// Two tries per seat, then a person takes over.
pub(super) const MAX_ATTEMPTS: usize = 2;
/// Page moves in one try (a slow site needs a few seconds per move).
pub(super) const MAX_STEPS: usize = 20;

/// What one seat's sign-in needs to know.
pub(super) struct Recipe {
    pub id: &'static str,
    /// Who sends the emailed code (`mail-code.sh --from`).
    pub sender: &'static str,
    /// The sites the page may be on while a secret is typed into it; anything else is refused.
    pub hosts: &'static [&'static str],
    /// Keychain services, in the order they are tried.
    pub services: &'static [&'static str],
}

const BOTH: &[&str] = &[PRIMARY, SECONDARY];

pub(super) const RECIPES: &[Recipe] = &[
    Recipe { id: "chatgpt", sender: "openai", hosts: &["chatgpt.com", "openai.com"], services: BOTH },
    Recipe { id: "claude", sender: "anthropic", hosts: &["claude.ai", "anthropic.com"], services: BOTH },
    Recipe { id: "deepseek", sender: "deepseek", hosts: &["deepseek.com"], services: BOTH },
    Recipe { id: "glm", sender: "z.ai", hosts: &["z.ai"], services: BOTH },
    Recipe { id: "grok", sender: "x.ai", hosts: &["grok.com", "x.ai"], services: BOTH },
    Recipe { id: "perplexity", sender: "perplexity", hosts: &["perplexity.ai"], services: BOTH },
];

#[must_use]
pub(super) fn recipe(id: &str) -> Option<&'static Recipe> {
    RECIPES.iter().find(|r| r.id == id)
}

#[must_use]
pub(super) fn restricted(id: &str) -> bool {
    RESTRICTED.contains(&id)
}

/// Why a sign-in did or did not happen.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Reason {
    SignedIn,
    Restricted,
    Unsupported,
    NoKeychain,
    NoEmail,
    Busy,
    NoAdapter,
    OpenFailed,
    Captcha,
    Signup,
    Blocked,
    Unknown,
    NoAccount,
    NoCode,
    Rejected,
    Stuck,
    NotSignedIn,
}

impl Reason {
    #[must_use]
    pub(super) fn as_str(self) -> &'static str {
        match self {
            Self::SignedIn => "signed-in",
            Self::Restricted => "restricted",
            Self::Unsupported => "unsupported",
            Self::NoKeychain => "no-keychain",
            Self::NoEmail => "no-email",
            Self::Busy => "busy",
            Self::NoAdapter => "no-adapter",
            Self::OpenFailed => "open-failed",
            Self::Captcha => "captcha",
            Self::Signup => "signup",
            Self::Blocked => "blocked",
            Self::Unknown => "unknown",
            Self::NoAccount => "no-account",
            Self::NoCode => "no-code",
            Self::Rejected => "rejected",
            Self::Stuck => "stuck",
            Self::NotSignedIn => "not-signed-in",
        }
    }
}

/// What the page asks the app for.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Ask {
    Email,
    Password,
    Code,
}

/// The app's next move after a page's answer.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Step {
    Ask(Ask),
    /// The page is moving (or was just filled in): wait, then ask again.
    Wait,
    Done,
    /// The site says this account does not exist: try the next identity.
    NoAccount,
    Stop(Reason),
}

/// The page's `loginStep` answer as a move. A page without the adapter yet (`adapter: false`) just waits;
/// anything unreadable stops with `unknown` rather than guessing.
#[must_use]
pub(super) fn step_from(v: &Value) -> Step {
    if v["adapter"] == false {
        return Step::Wait;
    }
    match v["need"].as_str().unwrap_or_default() {
        "email" => Step::Ask(Ask::Email),
        "password" => Step::Ask(Ask::Password),
        "code" => Step::Ask(Ask::Code),
        "continue" => Step::Wait,
        "done" => Step::Done,
        "noaccount" => Step::NoAccount,
        "captcha" => Step::Stop(Reason::Captcha),
        "signup" => Step::Stop(Reason::Signup),
        "blocked" => Step::Stop(Reason::Blocked),
        _ => Step::Stop(Reason::Unknown),
    }
}

/// How often one try may be asked for each thing: a site that asks again was refused.
#[derive(Debug, Default)]
pub(super) struct Budget {
    email: u8,
    password: u8,
    code: u8,
}

impl Budget {
    /// Spends one answer; false when the page has asked too often.
    pub(super) fn take(&mut self, ask: Ask) -> bool {
        let (used, max) = match ask {
            Ask::Email => (&mut self.email, 2),
            Ask::Password => (&mut self.password, 1),
            Ask::Code => (&mut self.code, 2),
        };
        *used += 1;
        *used <= max
    }
}

/// What `mail-code.sh` found.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Mail {
    Code(String),
    Link(String),
}

/// True when `host` is one of `hosts` or a subdomain of it.
#[must_use]
pub(super) fn host_ok(host: &str, hosts: &[&str]) -> bool {
    let host = host.to_ascii_lowercase();
    hosts.iter().any(|h| host == *h || host.strip_suffix(h).is_some_and(|p| p.ends_with('.')))
}

/// `https` and on one of the seat's own sites.
#[must_use]
pub(super) fn link_ok(link: &str, hosts: &[&str]) -> bool {
    tauri::Url::parse(link).is_ok_and(|u| u.scheme() == "https" && u.username().is_empty() && u.host_str().is_some_and(|h| host_ok(h, hosts)))
}

/// The newest `code: 123456` or `link: https://…` line of `mail-code.sh`'s output. A link off the seat's sites is dropped.
#[must_use]
pub(super) fn parse_mail(out: &str, hosts: &[&str]) -> Option<Mail> {
    out.lines().rev().find_map(|raw| {
        let line = raw.trim();
        if let Some(code) = line.strip_prefix("code:") {
            let code = code.trim();
            let fine = (4..=10).contains(&code.len()) && code.chars().all(|c| c.is_ascii_alphanumeric());
            return fine.then(|| Mail::Code(code.to_owned()));
        }
        let url = line.strip_prefix("link:")?.trim();
        link_ok(url, hosts).then(|| Mail::Link(url.to_owned()))
    })
}

/// The account name from `security find-generic-password`'s attribute listing: `"acct"<blob>="name"`.
#[must_use]
#[cfg_attr(not(target_os = "macos"), allow(dead_code))] // read only by the macOS Keychain reader; the tests read it everywhere
pub(super) fn parse_acct(attrs: &str) -> Option<String> {
    let rest = attrs.lines().find_map(|l| l.trim().strip_prefix("\"acct\"<blob>="))?;
    let name = rest.trim().strip_prefix('"')?.strip_suffix('"')?;
    (!name.is_empty()).then(|| name.to_owned())
}
