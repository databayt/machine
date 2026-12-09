//! The contribution grid: the year as week columns of seven rows (Sunday first), the level of each day and the month marks over
//! the columns. Moved from the page (`pure.ts`); `grid.fixture.json` holds what the page's version answered, and the test below
//! makes this one answer the same.

use std::collections::HashMap;

use serde::Serialize;
use ts_rs::TS;

use super::Day;

/// One day of the grid.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mathematics/types.ts")]
pub struct Cell {
    pub date: String,
    #[ts(type = "number")]
    pub count: u64,
    /// 0 for none, then four steps of the busiest day.
    #[ts(type = "number")]
    pub level: u8,
}

/// The first column where a month shows, for the labels over the grid.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mathematics/types.ts")]
pub struct MonthMark {
    /// 0 for January.
    #[ts(type = "number")]
    pub month: u8,
    #[ts(type = "number")]
    pub col: u32,
}

/// What the graph draws: week columns (a day outside the year, or after today, is null) and the month marks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "mathematics/types.ts")]
pub struct Grid {
    pub weeks: Vec<Vec<Option<Cell>>>,
    pub marks: Vec<MonthMark>,
}

/// 0 for none, then four steps of the busiest day (GitHub's quartiles).
#[must_use]
pub fn level_of(count: u64, max: u64) -> u8 {
    if count == 0 || max == 0 {
        return 0;
    }
    // count / max <= 0.25, written without division: 4 * count <= max
    let (c, m) = (u128::from(count) * 4, u128::from(max));
    if c <= m {
        1
    } else if c <= m * 2 {
        2
    } else if c <= m * 3 {
        3
    } else {
        4
    }
}

/// Days since 1970-01-01 of a civil date (proleptic Gregorian).
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// The civil date `YYYY-MM-DD` of a day count since 1970-01-01.
fn iso_of(days: i64) -> String {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}")
}

/// The day count of a `YYYY-MM-DD` text, if it is one.
fn parse_iso(s: &str) -> Option<i64> {
    let mut it = s.split('-');
    let (y, m, d) = (it.next()?.parse().ok()?, it.next()?.parse().ok()?, it.next()?.parse().ok()?);
    (it.next().is_none() && (1..=12).contains(&m) && (1..=31).contains(&d)).then(|| days_from_civil(y, m, d))
}

/// Today (UTC) as `YYYY-MM-DD`.
#[must_use]
pub fn today() -> String {
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    iso_of(i64::try_from(secs / 86_400).unwrap_or(0))
}

/// The year as week columns of seven rows (Sunday first). Cells outside the year, and days after `today`, are null; days the
/// data lacks are 0. An empty `days` is an honest empty grid.
#[must_use]
pub fn build_weeks(days: &[Day], year: i32, today: &str) -> Vec<Vec<Option<Cell>>> {
    let by: HashMap<&str, u64> = days.iter().map(|d| (d.date.as_str(), d.count)).collect();
    let start = days_from_civil(i64::from(year), 1, 1);
    let end = days_from_civil(i64::from(year), 12, 31).min(parse_iso(today).unwrap_or(i64::MAX));
    let max = days.iter().map(|d| d.count).max().unwrap_or(0);
    let mut weeks = Vec::new();
    // 1970-01-01 was a Thursday; Sunday is 0.
    let lead = usize::try_from((start + 4).rem_euclid(7)).unwrap_or(0);
    let mut col: Vec<Option<Cell>> = vec![None; lead];
    for t in start..=end.max(start) {
        if t > end {
            col.push(None);
        } else {
            let date = iso_of(t);
            let count = by.get(date.as_str()).copied().unwrap_or(0);
            col.push(Some(Cell { level: level_of(count, max), date, count }));
        }
        if col.len() == 7 {
            weeks.push(std::mem::take(&mut col));
        }
    }
    if !col.is_empty() {
        col.resize(7, None);
        weeks.push(col);
    }
    weeks
}

/// The column index where each month first appears.
#[must_use]
pub fn month_starts(weeks: &[Vec<Option<Cell>>]) -> Vec<MonthMark> {
    let mut out: Vec<MonthMark> = Vec::new();
    let mut last: Option<u8> = None;
    for (col, week) in weeks.iter().enumerate() {
        let Some(first) = week.iter().flatten().next() else { continue };
        let month = first.date.get(5..7).and_then(|m| m.parse::<u8>().ok()).map_or(0, |m| m.saturating_sub(1));
        if last != Some(month) {
            out.push(MonthMark { month, col: u32::try_from(col).unwrap_or(u32::MAX) });
            last = Some(month);
        }
    }
    out
}

/// The grid of a year over the days the data has.
#[must_use]
pub fn grid(days: &[Day], year: i32, today: &str) -> Grid {
    let weeks = build_weeks(days, year, today);
    let marks = month_starts(&weeks);
    Grid { weeks, marks }
}

#[cfg(test)]
#[path = "grid_test.rs"]
mod tests;
