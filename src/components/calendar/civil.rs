//! Days as numbers: the proleptic Gregorian calendar, `YYYY-MM-DD` text to days since 1970-01-01 and back. The page's day
//! text and these agree for every year it can show.

/// Days since 1970-01-01 of a civil date.
#[must_use]
pub(super) fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y.rem_euclid(400);
    let mp = i64::from((m + 9) % 12);
    let doy = (153 * mp + 2) / 5 + i64::from(d) - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// The civil date of a day number.
#[must_use]
pub(super) fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = u32::try_from(doy - (153 * mp + 2) / 5 + 1).unwrap_or(1);
    let m = u32::try_from(if mp < 10 { mp + 3 } else { mp - 9 }).unwrap_or(1);
    let y = yoe + era * 400 + i64::from(m <= 2);
    (y, m, d)
}

/// The day a `YYYY-MM-DD` text names (only its first ten characters are read); `None` for anything else, a date that does
/// not exist (`2026-02-30`) included.
#[must_use]
pub(super) fn parse_day(text: &str) -> Option<i64> {
    let b = text.as_bytes().get(..10)?;
    let digits = |r: std::ops::Range<usize>| -> Option<u32> {
        let part = b.get(r)?;
        if part.iter().all(u8::is_ascii_digit) { std::str::from_utf8(part).ok()?.parse().ok() } else { None }
    };
    if b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let (y, m, d) = (digits(0..4)?, digits(5..7)?, digits(8..10)?);
    let days = days_from_civil(i64::from(y), m, d);
    (civil_from_days(days) == (i64::from(y), m, d)).then_some(days)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn days_round_trip() {
        for (iso, days) in [("1970-01-01", 0), ("2000-02-29", 11_016), ("2026-12-20", 20_807), ("2027-01-01", 20_819)] {
            assert_eq!(parse_day(iso), Some(days), "{iso}");
            let (y, m, d) = civil_from_days(days);
            assert_eq!(format!("{y:04}-{m:02}-{d:02}"), iso);
        }
        assert_eq!(parse_day("2026-02-30"), None);
        assert_eq!(parse_day("nope"), None);
        assert_eq!(parse_day("2026-12-2"), None);
        assert_eq!(parse_day("2026-12-20T09:00:00Z"), Some(20_807));
    }
}
