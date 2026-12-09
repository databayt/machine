//! "12 KB", "1.4 MB": a file's size in words. The page used to build these; `sizes.fixture.json` holds what its version answered.

/// The size as the reader and the composer show it.
#[must_use]
#[allow(clippy::cast_precision_loss)] // a file is far below 2^53 bytes
pub(super) fn size_text(bytes: u64) -> String {
    if bytes < 1024 {
        return format!("{bytes} B");
    }
    if bytes < 1024 * 1024 {
        return format!("{} KB", (bytes as f64 / 1024.0).round());
    }
    format!("{} MB", ((bytes as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0)
}

#[cfg(test)]
#[path = "sizes_test.rs"]
mod tests;
