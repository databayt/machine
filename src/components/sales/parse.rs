use std::{collections::HashMap, fs, path::Path};

use serde_json::Value;

use super::{
    config::{KINDS, MAX_FILE_BYTES, VIDEO_HOST},
    today::arranged,
    types::{Approval, Company, Preview, PreviewVideo, SalesError, Today, TodayRow, Wave, WaveRow},
    validation::{valid_company_id, valid_wave},
    waves::{market_of, number_of, tally},
};

pub(super) fn bad(m: &str) -> SalesError {
    SalesError::Bad(m.to_owned())
}

// ---------------------------------------------------------------------------------------------
// Lenient field readers
// ---------------------------------------------------------------------------------------------
pub(super) fn text_of(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

pub(super) fn opt_text(v: &Value, key: &str) -> Option<String> {
    Some(text_of(v, key)).filter(|s| !s.is_empty())
}

pub(super) fn num(v: &Value, key: &str) -> Option<f64> {
    v.get(key).and_then(Value::as_f64).filter(|n| n.is_finite())
}

pub(super) fn count(v: &Value, key: &str) -> u32 {
    v.get(key).and_then(Value::as_u64).map_or(0, |n| u32::try_from(n).unwrap_or(u32::MAX))
}

pub(super) fn list<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key).and_then(Value::as_array).map_or(&[], Vec::as_slice)
}

pub(super) fn parse_json(text: &str) -> Option<Value> {
    serde_json::from_str::<Value>(text).ok().filter(Value::is_object)
}

/// The text of a file the app may read: a regular file under [`MAX_FILE_BYTES`].
pub(super) fn read_small(path: &Path) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > MAX_FILE_BYTES {
        return None;
    }
    fs::read_to_string(path).ok()
}

/// `today.json`; a row without a valid company id or of an unknown kind is dropped.
#[must_use]
pub fn parse_today(text: &str) -> Today {
    let Some(v) = parse_json(text) else { return Today::default() };
    let rows = list(&v, "rows")
        .iter()
        .filter_map(|r| {
            let kind = text_of(r, "kind");
            let company_id = text_of(r, "companyId");
            if !KINDS.contains(&kind.as_str()) || !valid_company_id(&company_id) {
                return None;
            }
            Some(TodayRow {
                kind,
                company_id,
                stage: text_of(r, "stage"),
                why_en: text_of(r, "why_en"),
                why_ar: text_of(r, "why_ar"),
                priority: num(r, "priority").unwrap_or(0.0),
            })
        })
        .collect();
    arranged(opt_text(&v, "asOf"), rows)
}

/// A proposal file: its rows (without a valid company id they are dropped) and who approved it, if anyone.
#[must_use]
pub fn parse_wave(text: &str) -> Option<Wave> {
    let v = parse_json(text)?;
    let wave = text_of(&v, "wave");
    if !valid_wave(&wave) {
        return None;
    }
    let rows: Vec<WaveRow> = list(&v, "rows")
        .iter()
        .filter(|r| valid_company_id(&text_of(r, "companyId")))
        .map(|r| WaveRow { company_id: text_of(r, "companyId"), lane: text_of(r, "lane"), segment: text_of(r, "segment"), variant_id: text_of(r, "variantId"), sent: r.get("sent").and_then(Value::as_bool).unwrap_or(false), market: market_of(&text_of(r, "segment")) })
        .collect();
    let approved = v.get("approved").filter(|a| a.is_object()).and_then(|a| {
        let by = text_of(a, "by");
        (!by.is_empty()).then(|| Approval { by, at: text_of(a, "at") })
    });
    let mut found = Wave { number: number_of(&wave), wave, created_at: opt_text(&v, "createdAt"), lane: text_of(&v, "lane"), size: u32::try_from(rows.len()).unwrap_or(u32::MAX).max(count(&v, "size")), rows, approved, previews: Vec::new(), sent: 0, open: true };
    tally(&mut found);
    Some(found)
}

/// A `video` object read as a preview film: its URL (and poster) must be on the CDN, else there is none.
fn video_of(v: &Value) -> Option<PreviewVideo> {
    let on_cdn = |s: String| (s.starts_with(VIDEO_HOST) && !s.chars().any(char::is_whitespace)).then_some(s);
    let url = on_cdn(text_of(v, "url"))?;
    let poster = v.get("poster").and_then(Value::as_str).and_then(|p| on_cdn(p.to_owned()));
    let seconds = v.get("seconds").and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok());
    Some(PreviewVideo { url, poster, seconds })
}

/// The bodies of the given variant ids from `variants.json` (a body is a string or a list of lines), with the film a `{video}` blank stands for: the variant's own, else the document's `media.video`.
#[must_use]
pub fn parse_previews(text: &str, ids: &[String]) -> Vec<Preview> {
    let Some(v) = parse_json(text) else { return Vec::new() };
    let shared = v.get("media").and_then(|m| m.get("video"));
    list(&v, "variants")
        .iter()
        .filter(|x| ids.contains(&text_of(x, "id")))
        .map(|x| {
            let body = match x.get("body") {
                Some(Value::Array(lines)) => lines.iter().filter_map(Value::as_str).collect::<Vec<_>>().join("\n"),
                Some(Value::String(s)) => s.clone(),
                _ => String::new(),
            };
            let video = if body.contains("{video}") { x.get("video").or(shared).and_then(video_of) } else { None };
            Preview { variant_id: text_of(x, "id"), lane: text_of(x, "lane"), lang: text_of(x, "lang"), subject: text_of(x, "subject"), body, video }
        })
        .collect()
}

/// Every proposal in `waves/`, oldest first (by `createdAt`, then by file name), each row marked sent from the wave's ledger.
pub(super) fn proposals(dir: &Path) -> Vec<Wave> {
    let Ok(files) = fs::read_dir(dir) else { return Vec::new() };
    let mut found: Vec<(String, String, Wave)> = files
        .filter_map(Result::ok)
        .filter(|e| e.file_name().to_string_lossy().ends_with(".proposal.json"))
        .filter_map(|e| {
            let mut wave = parse_wave(&read_small(&e.path())?)?;
            let sent = read_small(&dir.join(format!("{}.json", wave.wave))).map(|t| sent_ids(&t)).unwrap_or_default();
            for r in &mut wave.rows {
                r.sent = r.sent || sent.contains(&r.company_id);
            }
            tally(&mut wave);
            Some((wave.created_at.clone().unwrap_or_default(), e.file_name().to_string_lossy().into_owned(), wave))
        })
        .collect();
    found.sort_by(|a, b| (&a.0, &a.1).cmp(&(&b.0, &b.1)));
    found.into_iter().map(|(_, _, w)| w).collect()
}

/// The schools of a wave ledger whose first message went out: a `sent` row, or a `sent` or `touch` event. A queued card is not a message.
#[must_use]
pub fn sent_ids(ledger: &str) -> Vec<String> {
    let Some(v) = parse_json(ledger) else { return Vec::new() };
    list(&v, "rows")
        .iter()
        .filter(|r| text_of(r, "status") == "sent" || list(r, "events").iter().any(|e| matches!(text_of(e, "kind").as_str(), "sent" | "touch")))
        .map(|r| text_of(r, "companyId"))
        .collect()
}

/// A wave's message texts, from `variants.json`.
#[must_use]
pub fn with_previews(mut w: Wave, variants: Option<&str>) -> Wave {
    let mut ids: Vec<String> = w.rows.iter().map(|r| r.variant_id.clone()).collect();
    ids.sort();
    ids.dedup();
    w.previews = variants.map(|t| parse_previews(t, &ids)).unwrap_or_default();
    w
}

/// One page of `companies`: the records and the cursor of the next page, if any.
#[must_use]
pub fn parse_companies(text: &str) -> (Vec<Company>, Option<String>) {
    let Some(v) = parse_json(text) else { return (Vec::new(), None) };
    let rows = v.get("data").and_then(|d| d.get("companies")).or_else(|| v.get("companies")).and_then(Value::as_array).map_or(&[][..], Vec::as_slice);
    let companies = rows
        .iter()
        .filter(|c| valid_company_id(&text_of(c, "id")))
        .map(|c| Company {
            id: text_of(c, "id"),
            name: text_of(c, "name"),
            stage: text_of(c, "stage").to_ascii_uppercase(),
            // Twenty says `accountOwnerId`; kun's route says `ownerId` and already carries the owner's name.
            owner_id: Some(text_of(c, "accountOwnerId")).filter(|o| !o.is_empty()).unwrap_or_else(|| text_of(c, "ownerId")),
            owner: text_of(c, "owner"),
        })
        .collect();
    let info = v.get("pageInfo");
    let next = info
        .filter(|i| i.get("hasNextPage").and_then(Value::as_bool).unwrap_or(false))
        .and_then(|i| i.get("endCursor"))
        .and_then(Value::as_str)
        .filter(|c| !c.is_empty())
        .map(str::to_owned);
    (companies, next)
}

/// Workspace member id → display name, from a `workspaceMembers` page. Only the id and the name are read: no email, no avatar.
#[must_use]
pub fn parse_members(text: &str) -> HashMap<String, String> {
    let Some(v) = parse_json(text) else { return HashMap::new() };
    let rows = v.get("data").and_then(|d| d.get("workspaceMembers")).or_else(|| v.get("workspaceMembers")).and_then(Value::as_array).map_or(&[][..], Vec::as_slice);
    rows.iter()
        .filter_map(|m| {
            let name = m.get("name").map(|n| format!("{} {}", text_of(n, "firstName"), text_of(n, "lastName"))).unwrap_or_default();
            let name = name.trim().to_owned();
            let id = text_of(m, "id");
            (!id.is_empty() && !name.is_empty()).then_some((id, name))
        })
        .collect()
}

/// Fills each company's owner name from the members; a company whose owner is not listed keeps its id and no name.
#[must_use]
pub fn with_owners<S: std::hash::BuildHasher>(mut companies: Vec<Company>, members: &HashMap<String, String, S>) -> Vec<Company> {
    for c in &mut companies {
        if let (true, Some(n)) = (c.owner.is_empty(), members.get(&c.owner_id)) {
            c.owner.clone_from(n);
        }
    }
    companies
}
