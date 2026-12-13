use serde_json::Value;

use super::{
    config::{CLOSERS, LANES, MARKS, STAGES},
    jobs::{JobTone, job_tone},
    trial::{gate_checks, newest_first},
    types::{
        Baseline, BenchView, Case, CaseList, Gate, GuideSlug, JobRun, KbEntry, KbView, LaneScore,
        Media, Scorecard, StageBench, SupportError, WaChat, Week,
    },
    validation::valid_id,
};

pub(super) fn bad(m: &str) -> SupportError {
    SupportError::Bad(m.to_owned())
}

fn text_of(v: &Value, key: &str) -> String {
    match v.get(key) {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Number(n)) => n.to_string(),
        _ => String::new(),
    }
}

fn opt_text(v: &Value, key: &str) -> Option<String> {
    Some(text_of(v, key)).filter(|s| !s.is_empty())
}

/// `{image, video, audio, file}` counts; anything but an object is no media, a wrong-typed count is zero.
fn media_of(v: &Value, key: &str) -> Option<Media> {
    let m = v.get(key).filter(|m| m.is_object())?;
    let n = |k: &str| m.get(k).and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok()).unwrap_or(0);
    Some(Media { image: n("image"), video: n("video"), audio: n("audio"), file: n("file") })
}

pub(super) fn parse_json(text: &str) -> Option<Value> {
    serde_json::from_str(text).ok().filter(Value::is_object)
}

/// `cases.json`: a row without an id is skipped, a wrong-typed field is empty.
#[must_use]
pub fn parse_cases(text: &str) -> CaseList {
    let Some(root) = parse_json(text) else { return CaseList::default() };
    let cases = root
        .get("cases")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|c| c.is_object())
        .map(|c| Case {
            id: text_of(c, "id"),
            school: text_of(c, "school"),
            issue: c.get("issue").and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok()),
            url: opt_text(c, "url"),
            title: text_of(c, "title"),
            topic: text_of(c, "topic"),
            stage: text_of(c, "stage"),
            lane: text_of(c, "lane"),
            tier: c.get("tier").and_then(Value::as_u64).and_then(|n| u8::try_from(n).ok()),
            opened_at: opt_text(c, "openedAt"),
            sla_due_at: opt_text(c, "slaDueAt"),
            waiting_on: text_of(c, "waitingOn"),
            draft_path: opt_text(c, "draftPath"),
            updated_at: opt_text(c, "updatedAt"),
            send_requested: c.get("sendRequested").and_then(Value::as_bool).unwrap_or(false),
            closed_by: opt_text(c, "closedBy").filter(|s| CLOSERS.contains(&s.as_str())),
            quality: opt_text(c, "quality").filter(|s| MARKS.contains(&s.as_str())),
            door: opt_text(c, "door"),
            sender_role: opt_text(c, "senderRole"),
            inbox_id: opt_text(c, "inboxId"),
            media: media_of(c, "media"),
            read_at: opt_text(c, "readAt"),
            read_blocked: c.get("readBlocked").and_then(Value::as_bool).unwrap_or(false),
            kind: opt_text(c, "kind").filter(|k| ["guide", "change", "both"].contains(&k.as_str())),
            formula_blocked: c.get("formulaBlocked").and_then(Value::as_bool).unwrap_or(false),
            plan_id: opt_text(c, "planId"),
            queue: super::queue::queue_of(opt_text(c, "queue").as_deref(), &text_of(c, "stage")),
            wait_reason: super::queue::word_of(opt_text(c, "waitReason").as_deref()),
            brain_at: opt_text(c, "brainAt"),
            playbook: opt_text(c, "playbook").filter(|p| super::valid_id(p)),
            confidence: c.get("confidence").and_then(Value::as_f64).filter(|n| (0.0..=1.0).contains(n)),
        })
        .filter(|c| !c.id.is_empty())
        .collect();
    CaseList { updated: opt_text(&root, "updated"), cases }
}

/// `bench.json`.
#[must_use]
pub fn parse_bench(text: &str) -> BenchView {
    let Some(root) = parse_json(text) else { return BenchView::default() };
    let mut stages: Vec<StageBench> = root
        .get("stages")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter(|(_, v)| v.is_object())
        .map(|(name, v)| {
            let scores = v.get("lanes").and_then(Value::as_object);
            let mut lanes: Vec<LaneScore> = scores
                .into_iter()
                .flatten()
                .filter(|(_, s)| s.is_object())
                .map(|(lane, s)| LaneScore {
                    lane: lane.clone(),
                    score: s.get("score").and_then(Value::as_f64).unwrap_or(0.0),
                    n: s.get("n").and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok()).unwrap_or(0),
                })
                .collect();
            lanes.sort_by_key(|l| (LANES.iter().position(|x| *x == l.lane).unwrap_or(LANES.len()), l.lane.clone()));
            StageBench {
                stage: name.clone(),
                holder: text_of(v, "holder"),
                pinned: opt_text(v, "pinned"),
                live_pass: v.get("livePass").and_then(Value::as_f64),
                lanes,
            }
        })
        .collect();
    stages.sort_by_key(|s| (STAGES.iter().position(|x| *x == s.stage).unwrap_or(STAGES.len()), s.stage.clone()));
    BenchView { updated: opt_text(&root, "updated"), stages }
}

/// `kb-today.json`.
#[must_use]
pub fn parse_kb(text: &str) -> KbView {
    let Some(root) = parse_json(text) else { return KbView::default() };
    let entries = root
        .get("entries")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|e| e.is_object())
        .map(|e| KbEntry {
            id: text_of(e, "id"),
            symptom: text_of(e, "symptom"),
            guide_slug: text_of(e, "guideSlug"),
            status: text_of(e, "status"),
            created_at: opt_text(e, "createdAt"),
        })
        .filter(|e| !e.id.is_empty())
        .collect();
    KbView { date: opt_text(&root, "date"), entries }
}

/// `runs/support:<job>.json`; `None` text (no file) is a job that never ran.
#[must_use]
pub fn parse_run(job: &str, text: Option<&str>) -> JobRun {
    let none = JobRun { job: job.to_owned(), status: "none".to_owned(), tone: JobTone::None, ..JobRun::default() };
    let Some(v) = text.and_then(parse_json) else { return none };
    let status = text_of(&v, "status");
    let needs_human = v.get("needs_human").and_then(Value::as_bool).unwrap_or(false);
    JobRun {
        job: job.to_owned(),
        tone: job_tone(&status, needs_human),
        status: if status.is_empty() { "none".to_owned() } else { status },
        ts: opt_text(&v, "ts"),
        started: opt_text(&v, "started"),
        summary: text_of(&v, "summary"),
        needs_human,
    }
}

fn count(v: &Value, key: &str) -> u32 {
    v.get(key).and_then(Value::as_u64).and_then(|n| u32::try_from(n).ok()).unwrap_or(0)
}

fn num(v: &Value, key: &str) -> Option<f64> {
    v.get(key).and_then(Value::as_f64).filter(|n| n.is_finite())
}

/// `scorecard.json`: a missing, broken or odd file is an empty scorecard, a wrong-typed field is zero or empty.
#[must_use]
pub fn parse_scorecard(text: &str) -> Scorecard {
    let Some(root) = parse_json(text) else { return Scorecard::default() };
    let base = root.get("baseline").filter(|b| b.is_object());
    let weeks = root
        .get("weeks")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|w| w.is_object())
        .map(|w| Week {
            week: text_of(w, "week"),
            cases: count(w, "cases"),
            closed_ali: count(w, "closedAli"),
            closed_ali_agent: count(w, "closedAliAgent"),
            escalated: count(w, "escalated"),
            open: count(w, "open"),
            median_first_reply_min: num(w, "medianFirstReplyMin"),
            p90_first_reply_min: num(w, "p90FirstReplyMin"),
            median_close_min: num(w, "medianCloseMin"),
            quality_up: count(w, "qualityUp"),
            quality_down: count(w, "qualityDown"),
            privacy_blocks: count(w, "privacyBlocks"),
        })
        .filter(|w| !w.week.is_empty())
        .collect();
    let gate = root.get("gate").filter(|g| g.is_object()).map(|g| Gate {
        closed_share: num(g, "closedShare"),
        quality_share: num(g, "qualityShare"),
        privacy_incidents: count(g, "privacyIncidents"),
        median_first_reply_min: num(g, "medianFirstReplyMin"),
        pass: g.get("pass").and_then(Value::as_bool).unwrap_or(false),
        reasons: g.get("reasons").and_then(Value::as_array).into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect(),
        checks: Vec::new(),
    });
    let mut card = Scorecard {
        updated: opt_text(&root, "updated"),
        baseline: Baseline {
            median_first_reply_min: base.and_then(|b| num(b, "medianFirstReplyMin")),
            p90_first_reply_min: base.and_then(|b| num(b, "p90FirstReplyMin")),
        },
        weeks,
        gate,
    };
    if let Some(g) = card.gate.as_mut() {
        g.checks = gate_checks(g);
    }
    newest_first(&mut card);
    card
}

/// The guides in `support-index.json` (an array of rows with a `slug`); anything else is no guides.
#[must_use]
pub fn parse_guides(text: &str) -> Vec<GuideSlug> {
    let Ok(Value::Array(rows)) = serde_json::from_str::<Value>(text) else { return Vec::new() };
    let title = |r: &Value, l: &str| r.get("title").and_then(|t| t.get(l)).and_then(Value::as_str).unwrap_or_default().to_owned();
    rows.iter()
        .filter_map(|r| {
            let slug = r.get("slug").and_then(Value::as_str)?;
            valid_id(slug).then(|| GuideSlug { slug: slug.to_owned(), title_en: title(r, "en"), title_ar: title(r, "ar") })
        })
        .collect()
}

/// `sqlite3` rows `id\x1fname\x1fsessionType` → chats; rows without an id or a name are skipped.
#[must_use]
pub fn parse_wa_chats(out: &str) -> Vec<WaChat> {
    out.lines()
        .filter_map(|line| {
            let mut parts = line.split('\u{1f}');
            let id = parts.next()?.trim().parse().ok()?;
            let name = parts.next()?.trim().to_owned();
            let group = parts.next().is_some_and(|k| k.trim() == "1");
            (!name.is_empty()).then_some(WaChat { id, name, group })
        })
        .collect()
}
