/// The longest post text, in characters (kun's limit).
pub const MAX_TEXT: usize = 4000;
/// The longest draft brief, in characters.
pub const MAX_BRIEF: usize = 2000;
/// The longest refinement instruction, in characters.
pub const MAX_INSTRUCTION: usize = 1000;
/// The most media one post or draft carries.
pub const MAX_MEDIA: usize = 10;
/// The longest media URL, in characters.
pub const MAX_URL: usize = 2048;
/// The most channels one post is sent to.
pub const MAX_CHANNELS: usize = 12;
/// The longest note on a rejected draft, in characters.
pub const MAX_NOTE: usize = 500;
/// The reasons a draft can be rejected for (kun's list).
pub const DISMISS_REASONS: [&str; 7] = ["hook", "two-posts", "untrue", "register", "cta", "length", "other"];
