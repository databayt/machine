/// A text file up to this size is shown whole; a bigger one is "binary" (size + Open in Finder).
pub(super) const MAX_TEXT: u64 = 1024 * 1024;
/// An image up to this size is sent as base64.
pub(super) const MAX_IMAGE: u64 = 5 * 1024 * 1024;
/// A folder lists at most this many entries.
pub(super) const MAX_ENTRIES: usize = 5000;

/// The most matches `complete` returns.
pub(super) const MAX_MATCHES: usize = 50;
/// The most tags `tags` resolves.
pub(super) const MAX_TAGS: usize = 20;
/// Folders that are never offered unless the person typed their name.
pub(super) const SKIPPED: [&str; 4] = [".git", "node_modules", "target", ".next"];

/// How long a repo's file list is kept while the person types.
pub(super) const PROJECT_TTL: std::time::Duration = std::time::Duration::from_secs(10);

/// The ids no synced folder may take.
pub(super) const FIXED_IDS: [&str; 3] = ["home", "disk", "archive"];
/// The remote the company archive lives on, and the folder that is its root.
pub(super) const ARCHIVE_REMOTE: &str = "hidrive:";
pub(super) const ARCHIVE_ROOT: &str = "hidrive:archive";
/// How long one `rclone` call may run.
pub(super) const RCLONE_LIMIT: std::time::Duration = std::time::Duration::from_secs(8);
/// How long an archive folder listing is kept, and how long "is rclone set up" is.
pub(super) const LISTING_TTL: std::time::Duration = std::time::Duration::from_mins(1);
pub(super) const ARCHIVE_TTL: std::time::Duration = std::time::Duration::from_mins(10);
/// The most bytes of one listing that are read, and the most listings kept.
pub(super) const MAX_LISTING_BYTES: u64 = 2 * 1024 * 1024;
pub(super) const MAX_LISTINGS: usize = 200;
