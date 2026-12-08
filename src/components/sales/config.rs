use std::time::Duration;

pub(super) const DEFAULT_TWENTY: &str = "https://crm-api.databayt.org";

pub(super) const KEY_NAME: &str = "TWENTY_API_KEY";

/// The owner's CRM key in the macOS Keychain: service, account.
pub(super) const OWNER_KEYCHAIN: (&str, &str) = ("databayt-twenty", "hogwarts");

pub(super) const APPROVE_TIMEOUT: Duration = Duration::from_mins(2);

pub(super) const SCRIPT_TIMEOUT: Duration = Duration::from_secs(90);

/// Where the pnpm 10 wrapper lives under the home folder.
pub(super) const PNPM10: &str = ".cache/cf-build/pnpm10";

/// The kinds `log.ts` records.
pub const LOG_KINDS: [&str; 4] = ["sent", "replied", "paid", "note"];

/// The longest note, in characters.
pub const MAX_NOTE: usize = 500;

/// The longest message text put into a `wa.me` link, in characters.
pub const MAX_TEXT: usize = 4000;

/// The highest touch number accepted.
pub const MAX_TOUCH: u32 = 99;

pub(super) const HTTP_TIMEOUT: Duration = Duration::from_secs(20);

/// The most pages of 200 companies one read follows.
pub(super) const MAX_PAGES: usize = 40;

/// The biggest state file the app reads, in bytes.
pub(super) const MAX_FILE_BYTES: u64 = 8 * 1024 * 1024;

/// The kinds a row of today can be.
pub const KINDS: [&str; 5] = ["reply", "stall", "payment", "warm", "draft"];

/// The only host a preview plays from: a message's video is the company's own film.
pub(super) const VIDEO_HOST: &str = "https://cdn.databayt.org/";

/// The most ids one `id[in]` filter carries (it rides in the query string).
pub const IDS_PER_FILTER: usize = 50;

/// The open stages, as Twenty filters them (REST has no `nin`).
pub const OPEN_FILTER: &str = "and(stage[neq]:COLD,stage[neq]:LOST)";
