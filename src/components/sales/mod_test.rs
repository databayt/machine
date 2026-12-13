use super::*;
use std::{fs, path::Path, time::Duration};

use super::{scripts::or_failure, types::Ran};

const TODAY: &str = include_str!("fixtures/today.json");
const PROPOSAL: &str = include_str!("fixtures/proposal.json");
const APPROVED: &str = include_str!("fixtures/proposal-approved.json");
const VARIANTS: &str = include_str!("fixtures/variants.json");
const METRICS: &str = include_str!("fixtures/metrics.json");
const COMPANY: &str = include_str!("fixtures/twenty-company.json");
const COMPANIES: &str = include_str!("fixtures/twenty-companies.json");

#[test]
fn today_keeps_valid_rows_only() {
    let t = parse_today(TODAY);
    assert_eq!(t.as_of.as_deref(), Some("2026-12-02T08:00:00Z"));
    assert_eq!(t.rows.len(), 4, "no company id and an unknown kind are dropped");
    assert!(t.rows.iter().any(|r| r.kind == "draft"));
    let kinds: Vec<&str> = t.rows.iter().map(|r| r.kind.as_str()).collect();
    assert_eq!(kinds, ["reply", "payment", "warm", "draft"], "highest priority first");
    assert_eq!(t.rows[0].why_ar, "سأل عن السعر");
    assert!((t.rows[0].priority - 90.0).abs() < f64::EPSILON);
    assert_eq!(t.due.len(), 1, "the payment is the Due tab's");
    assert_eq!(t.by_step["talking"].len(), 2, "the reply and the warm school stand at talking");
    assert_eq!(t.by_step["trial"][0].kind, "payment", "a pilot school is at the trial step");
    assert!(!t.by_step.contains_key("paying"), "a step with no school has no entry");
}

#[test]
fn broken_or_missing_files_are_empty() {
    for bad in ["", "not json", "[]", "null", r#"{"rows": 7}"#] {
        assert_eq!(parse_today(bad), Today::default(), "{bad}");
        assert_eq!(parse_metrics(bad), Metrics::default(), "{bad}");
    }
    assert!(parse_wave("nope").is_none());
    assert!(parse_wave(r#"{"wave":"../x"}"#).is_none(), "a wave id is a plain name");
    let dir = tempfile::tempdir().unwrap();
    let s = read_state(dir.path(), dir.path());
    assert!(s.today.rows.is_empty() && s.waves.is_empty() && s.metrics.stages.is_empty());
}

#[test]
fn wave_drops_rows_without_a_company_and_reads_the_approval() {
    let w = parse_wave(PROPOSAL).unwrap();
    assert_eq!((w.wave.as_str(), w.lane.as_str()), ("w2", "whatsapp"));
    assert_eq!(w.rows.len(), 2);
    assert_eq!(w.size, 3, "the file's size wins when it is bigger");
    assert!(w.approved.is_none());
    let a = parse_wave(APPROVED).unwrap().approved.unwrap();
    assert_eq!((a.by.as_str(), a.at.as_str()), ("tester", "2026-11-20T09:00:00Z"));
}

#[test]
fn previews_are_the_bodies_of_the_variants_the_rows_use() {
    let p = parse_previews(VARIANTS, &["wa-ar@1".to_owned(), "wa-ar@2".to_owned()]);
    assert_eq!(p.len(), 2);
    assert_eq!(p[0].body, "Hello {school}\n\nSecond line", "a list of lines joins with newlines");
    assert_eq!(p[1].body, "Challenger body");
    assert_eq!(parse_previews(VARIANTS, &[]).len(), 0);
}

#[test]
fn a_preview_carries_the_video_its_blank_stands_for() {
    let ids = ["a".to_owned(), "b".to_owned(), "c".to_owned(), "d".to_owned()];
    let doc = r#"{"media":{"video":{"id":"p@v2","url":"https://cdn.databayt.org/m/p.mp4","poster":"https://cdn.databayt.org/m/p.jpg","seconds":120}},
      "variants":[
        {"id":"a","lang":"ar","body":"Hi {video}","video":{"url":"https://cdn.databayt.org/own.mp4"}},
        {"id":"b","lang":"ar","body":["Hi","{video}"]},
        {"id":"c","lang":"ar","body":"No film here"},
        {"id":"d","lang":"ar","body":"Hi {video}","video":{"url":"https://evil.example/x.mp4"}}]}"#;
    let p = parse_previews(doc, &ids);
    assert_eq!(p[0].video.as_ref().unwrap().url, "https://cdn.databayt.org/own.mp4", "its own film wins");
    assert!(p[0].video.as_ref().unwrap().poster.is_none());
    let b = p[1].video.as_ref().unwrap();
    assert_eq!((b.url.as_str(), b.poster.as_deref(), b.seconds), ("https://cdn.databayt.org/m/p.mp4", Some("https://cdn.databayt.org/m/p.jpg"), Some(120)), "the document's film backs it up");
    assert!(p[2].video.is_none(), "no {{video}} in the body, no film");
    assert!(p[3].video.is_none(), "a foreign URL is no film");
    let odd = r#"{"media":{"video":{"url":"https://cdn.databayt.org/m/p.mp4","poster":"http://x.test/p.jpg"}},"variants":[{"id":"a","body":"{video}"}]}"#;
    assert!(parse_previews(odd, &ids)[0].video.as_ref().unwrap().poster.is_none(), "a foreign poster is dropped");
}

#[test]
fn every_proposal_is_read_oldest_first_and_knows_what_was_sent() {
    let dir = tempfile::tempdir().unwrap();
    let home = dir.path();
    let waves = home.join("scripts/crm/.data/waves");
    fs::create_dir_all(&waves).unwrap();
    fs::create_dir_all(home.join("scripts/funnel/templates")).unwrap();
    fs::write(waves.join("w1.proposal.json"), APPROVED).unwrap();
    fs::write(waves.join("w2.proposal.json"), PROPOSAL).unwrap();
    fs::write(waves.join("w3.json"), "{}").unwrap();
    fs::write(home.join("scripts/funnel/templates/variants.json"), VARIANTS).unwrap();
    fs::write(home.join("scripts/crm/.data/sales-metrics.json"), METRICS).unwrap();
    let s = read_state(home, home);
    assert_eq!(s.waves.len(), 2);
    let w = &s.waves[1];
    assert_eq!(w.wave, "w2");
    assert!(w.rows.iter().all(|r| !r.sent), "no ledger, nothing sent");
    assert_eq!(w.previews.len(), 1, "only the variants the rows name");
    assert_eq!(s.metrics.stages.len(), 3);
}

#[test]
fn metrics_keep_nulls_as_none() {
    let m = parse_metrics(METRICS);
    assert_eq!(m.as_of.as_deref(), Some("2026-12-02T07:00:00Z"));
    assert!(m.stages[0].conv.is_none());
    let c = m.stages[1].conv.as_ref().unwrap();
    assert_eq!((c.n, c.lo, c.hi), (8, 0.1, 0.5));
    assert_eq!(m.velocity[1].median_days, None);
    assert_eq!(m.variants[1].rate, None);
    assert!(m.variants[0].active && !m.variants[1].active);
    let cash = m.cash.unwrap();
    assert!((cash.pipeline_sar - 4200.5).abs() < f64::EPSILON);
    assert_eq!(cash.prob_source, "prior");
    assert_eq!(m.bottlenecks[1].conv, None);
    assert_eq!(m.bottlenecks[0].lever_ar, "تابع خلال يوم");
}

#[test]
fn companies_page_and_open_stages() {
    let (rows, next) = parse_companies(COMPANIES);
    assert_eq!(rows.len(), 5);
    assert!(next.is_none());
    assert_eq!(rows[2].stage, "PILOT", "stages read upper case");
    let open: Vec<&str> = rows.iter().filter(|c| is_open_stage(&c.stage)).map(|c| c.name.as_str()).collect();
    assert_eq!(open, ["Fake School A", "Fake School C"], "cold, lost and no stage are not open");
    let more = r#"{"data":{"companies":[]},"pageInfo":{"endCursor":"abc==","hasNextPage":true}}"#;
    assert_eq!(parse_companies(more).1.as_deref(), Some("abc=="));
}

#[test]
fn owners_come_from_the_members_by_id_and_carry_no_contact_detail() {
    let (rows, _) = parse_companies(COMPANIES);
    assert_eq!(rows[0].owner_id, "00000000-0000-4000-8000-0000000000a1");
    assert_eq!(rows[1].owner_id, "", "no owner reads as empty");
    let members = r#"{"data":{"workspaceMembers":[{"id":"00000000-0000-4000-8000-0000000000a1","name":{"firstName":"Moutaz","lastName":""},"userEmail":"x@y.z"},{"id":"nameless","name":{"firstName":"","lastName":""}}]}}"#;
    let named = with_owners(rows, &parse_members(members));
    assert_eq!(named[0].owner, "Moutaz");
    assert_eq!(named[1].owner, "");
    assert!(!format!("{:?}", named[0]).contains("x@y.z"));
    let from_kun = r#"{"companies":[{"id":"00000000-0000-4000-8000-000000000001","name":"A","stage":"warm","ownerId":"o1","owner":"Aseel"}]}"#;
    let kun = parse_companies(from_kun).0;
    assert_eq!((kun[0].owner_id.as_str(), kun[0].owner.as_str()), ("o1", "Aseel"));
}

#[test]
fn the_phone_becomes_digits_only_and_a_wa_me_link() {
    assert_eq!(phone_digits(COMPANY), "249912300000");
    assert_eq!(wa_url("249912300000").as_deref(), Some("https://wa.me/249912300000"));
    let composite = r#"{"phones":{"primaryPhoneNumber":"912300000","primaryPhoneCallingCode":"+249"}}"#;
    assert_eq!(phone_digits(composite), "249912300000");
    assert_eq!(phone_digits(r#"{"name":"x"}"#), "");
    assert_eq!(wa_url(""), None);
    assert_eq!(wa_url("123"), None, "too short");
    assert_eq!(wa_url("1234567890123456"), None, "too long");
}

#[test]
fn ids_and_the_approve_command_are_checked() {
    assert!(valid_company_id("00000000-0000-4000-8000-000000000001"));
    assert!(!valid_company_id("../etc/passwd"));
    assert!(valid_wave("w2") && valid_wave("2026-12-02.a") && !valid_wave("") && !valid_wave("a b") && !valid_wave("..") && !valid_wave(".x"));
    let args = approve_args(Path::new("/h"), "w2", "osman").unwrap();
    assert_eq!(args, ["--config.verify-deps-before-run=false", "--dir", "/h", "exec", "tsx", "scripts/funnel/next-wave.ts", "--approve", "w2", "--by", "osman"]);
    assert!(approve_args(Path::new("/h"), "w2; rm", "osman").is_err());
    assert!(approve_args(Path::new("/h"), "w2", "Bad Login").is_err());
}

#[test]
fn tail_keeps_the_end() {
    assert_eq!(tail("  short  ", 10), "short");
    assert_eq!(tail("abcdefghij", 3), "hij");
}

const ID: &str = "00000000-0000-4000-8000-000000000001";

fn log(kind: &str, note: Option<&str>, wave: Option<&str>, touch: Option<u32>) -> Result<Vec<String>, SalesError> {
    log_args(Path::new("/h"), ID, kind, "osman", note, wave, touch)
}

#[test]
fn log_args_are_checked_and_one_entry_each() {
    let a = log("sent", None, Some("w2"), Some(1)).unwrap();
    assert_eq!(a, ["--config.verify-deps-before-run=false", "--dir", "/h", "exec", "tsx", "scripts/funnel/log.ts", &format!("--company={ID}"), "--kind=sent", "--by=osman", "--wave=w2", "--touch=1"]);
    let note = log("note", Some("  called; \"quote\" $(rm -rf) -x  "), None, None).unwrap();
    assert_eq!(note.last().unwrap(), "--note=called; \"quote\" $(rm -rf) -x", "trimmed, one argv element, no shell");
    assert_eq!(log("note", Some("   "), None, None).unwrap().len(), 9, "a blank note is not sent");
    for kind in LOG_KINDS {
        assert!(log(kind, None, None, None).is_ok(), "{kind}");
    }
    for bad_kind in ["", "Sent", "sent;ls", "approve", "--kind=x"] {
        assert!(log(bad_kind, None, None, None).is_err(), "{bad_kind}");
    }
    assert!(log_args(Path::new("/h"), "../etc", "sent", "osman", None, None, None).is_err());
    assert!(log_args(Path::new("/h"), ID, "sent", "Bad Login", None, None, None).is_err());
    assert!(log("note", Some(&"x".repeat(500)), None, None).is_ok());
    assert!(log("note", Some(&"x".repeat(501)), None, None).is_err());
    assert!(log("note", Some(&"س".repeat(500)), None, None).is_ok(), "the limit counts characters, not bytes");
    assert!(log("note", Some("a\0b"), None, None).is_err());
    assert!(log("note", Some("two\nlines"), None, None).is_ok());
    assert!(log("sent", None, Some("w2; rm"), None).is_err());
    assert!(log("sent", None, None, Some(0)).is_err());
    assert!(log("sent", None, None, Some(100)).is_err());
}

#[test]
fn render_args_need_a_company_id() {
    assert_eq!(render_args(Path::new("/h"), ID).unwrap(), ["--config.verify-deps-before-run=false", "--dir", "/h", "exec", "tsx", "scripts/funnel/render.ts", &format!("--company={ID}")]);
    assert!(render_args(Path::new("/h"), "nope").is_err());
}

#[test]
fn the_log_answer_is_one_json_line() {
    let ok = parse_log(r#"{"ok":true,"wave":"w2","event":"sent","stage":"CONTACTED"}"#).unwrap();
    assert_eq!((ok.wave.as_deref(), ok.event.as_str(), ok.stage.as_deref()), (Some("w2"), "sent", Some("CONTACTED")));
    let nulls = parse_log(r#"{"ok":true,"wave":null,"event":"note","stage":null}"#).unwrap();
    assert_eq!((nulls.wave, nulls.stage), (None, None));
    let banner = parse_log("\n> hogwarts@ tsx\n{\"ok\":true,\"wave\":null,\"event\":\"paid\",\"stage\":\"PAID\"}\n").unwrap();
    assert_eq!(banner.event, "paid", "the last JSON line wins over a banner");
    let no = parse_log(r#"{"ok":false,"error":"no such company"}"#).unwrap_err();
    assert_eq!(no.to_string(), "no such company");
    assert!(parse_log(r#"{"ok":false}"#).is_err());
    for garbage in ["", "boom", "[]", "{", r#"{"event":"sent"}"#, r#"{"ok":"yes"}"#, r#"{"ok":true}"#] {
        assert!(parse_log(garbage).is_err(), "{garbage}");
    }
}

#[test]
fn the_render_answer_is_not_approved_or_a_text() {
    let r = parse_render(r#"{"ok":true,"wave":"w2","approved":true,"lane":"whatsapp","variantId":"wa-ar@2","touch":1,"text":"مرحبا مدرسة"}"#).unwrap();
    assert!(r.approved);
    assert_eq!((r.wave.as_deref(), r.variant_id.as_deref(), r.touch, r.text.as_deref()), (Some("w2"), Some("wa-ar@2"), Some(1), Some("مرحبا مدرسة")));
    assert_eq!(parse_render(r#"{"ok":true,"approved":false}"#).unwrap(), Rendered::default());
    assert!(parse_render(r#"{"ok":false,"error":"bad"}"#).is_err());
    assert!(parse_render(r#"{"ok":true,"approved":true,"wave":"w2","text":"  "}"#).is_err(), "approved with no text is an error");
    assert!(parse_render(r#"{"ok":true,"approved":true,"wave":"../x","text":"x"}"#).is_err(), "the wave id is checked");
    assert_eq!(parse_render(r#"{"ok":true,"approved":true,"wave":"w2","touch":500,"text":"x"}"#).unwrap().touch, None);
    assert!(parse_render("garbage").is_err());
}

#[test]
fn a_failed_run_with_no_json_reads_as_its_own_last_line() {
    let ran = Ran { ok: false, stdout: String::new(), stderr: "warn\n\nERR_PNPM_NOPE it broke\n".to_owned() };
    assert_eq!(or_failure(parse_log(&ran.stdout), &ran).unwrap_err().to_string(), "ERR_PNPM_NOPE it broke");
    let said = Ran { ok: false, stdout: r#"{"ok":false,"error":"no such company"}"#.to_owned(), stderr: "noise".to_owned() };
    assert_eq!(or_failure(parse_log(&said.stdout), &said).unwrap_err().to_string(), "no such company", "the script's own reason wins");
}

#[test]
fn the_text_goes_in_the_link_encoded() {
    assert_eq!(wa_url_text("249912300000", None).as_deref(), Some("https://wa.me/249912300000"));
    assert_eq!(wa_url_text("249912300000", Some("  \n")).as_deref(), Some("https://wa.me/249912300000"), "blank text is no text");
    assert_eq!(wa_url_text("249912300000", Some("hi there&x=1\nok")).as_deref(), Some("https://wa.me/249912300000?text=hi%20there%26x%3D1%0Aok"));
    assert_eq!(wa_url_text("249912300000", Some("مرحبا")).as_deref(), Some("https://wa.me/249912300000?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7"));
    assert_eq!(wa_url_text("12", Some("x")), None, "a bad number is no link");
    assert_eq!(wa_url_text("249912300000", Some(&"x".repeat(4001))), None);
    assert!(wa_url_text("249912300000", Some(&"س".repeat(4000))).is_some());
    assert_eq!(pct_encode("a-b_c.d~e f"), "a-b_c.d~e%20f");
}

#[test]
fn the_script_path_starts_with_pnpm_10() {
    let dir = tempfile::tempdir().unwrap();
    let home = dir.path();
    let p10 = home.join(".cache/cf-build/pnpm10");
    fs::create_dir_all(&p10).unwrap();
    let name = if cfg!(windows) { "pnpm.cmd" } else { "pnpm" };
    fs::write(p10.join(name), "").unwrap();
    let other = home.join("bin");
    fs::create_dir_all(&other).unwrap();
    fs::write(other.join(name), "").unwrap();
    let path = script_path(home, std::slice::from_ref(&other));
    let parts: Vec<_> = std::env::split_paths(&path).collect();
    assert_eq!(parts, [p10.clone(), other]);
    assert_eq!(find_pnpm(&path), Some(p10.join(name)), "pnpm 10 is the one found");
}

#[test]
fn the_newest_draft_wins_by_time_then_touch() {
    let other = "00000000-0000-4000-8000-000000000002";
    let dir = tempfile::tempdir().unwrap();
    let drafts = dir.path();
    let put = |wave: &str, name: &str, text: &str, secs: u64| {
        fs::create_dir_all(drafts.join(wave)).unwrap();
        let f = fs::File::create(drafts.join(wave).join(name)).unwrap();
        std::io::Write::write_all(&mut &f, text.as_bytes()).unwrap();
        f.set_modified(std::time::UNIX_EPOCH + Duration::from_secs(secs)).unwrap();
    };
    assert!(newest_draft(drafts, ID).is_none());
    put("w1", &format!("{ID}-t1.md"), "old", 100);
    put("w2", &format!("{ID}-t1.md"), "newer wave", 200);
    put("w2", &format!("{ID}-t2.md"), "same time, later touch", 200);
    put("w2", &format!("{other}-t9.md"), "someone else", 900);
    put("w2", &format!("{ID}-tx.md"), "not a touch", 999);
    put("w2", &format!("{ID}-t3.txt"), "not markdown", 999);
    put("bad wave", &format!("{ID}-t4.md"), "not a wave dir", 999);
    let d = newest_draft(drafts, ID).unwrap();
    assert_eq!((d.wave.as_str(), d.touch, d.text.as_str()), ("w2", 2, "same time, later touch"));
    assert_eq!(newest_draft(drafts, other).unwrap().text, "someone else");
    assert!(newest_draft(drafts, "../x").is_none());
    assert!(newest_draft(&drafts.join("missing"), ID).is_none());
}

#[test]
fn ids_filters_chunk_valid_ids_only() {
    let id = |n: usize| format!("{n:08}-0000-0000-0000-000000000000");
    let ids: Vec<String> = (0..=IDS_PER_FILTER).map(id).chain(["nope".to_owned()]).collect();
    let f = ids_filters(&ids);
    assert_eq!(f.len(), 2);
    assert!(f[0].starts_with("id[in]:[00000000-0000-0000-0000-000000000000,"));
    assert_eq!(f[1], format!("id[in]:[{}]", id(IDS_PER_FILTER)));
    assert_eq!(ids_filters(&["x".to_owned()]), Vec::<String>::new());
}

#[test]
fn open_filter_excludes_cold_and_lost() {
    assert_eq!(OPEN_FILTER, "and(stage[neq]:COLD,stage[neq]:LOST)");
    assert_eq!(pct_encode("id[in]:[a]"), "id%5Bin%5D%3A%5Ba%5D");
}

#[test]
fn a_queued_card_is_not_a_sent_message() {
    let ledger = r#"{"rows":[
        {"companyId":"a","status":"queued","events":[]},
        {"companyId":"b","status":"queued","events":[{"kind":"sent","touch":1}]},
        {"companyId":"c","status":"sent","events":[]},
        {"companyId":"d","status":"queued","events":[{"kind":"note"}]}]}"#;
    assert_eq!(sent_ids(ledger), vec!["b", "c"]);
    assert_eq!(sent_ids("nope"), Vec::<String>::new());
}

#[test]
fn the_line_is_read_with_its_math_and_is_none_in_an_older_file() {
    assert!(parse_metrics(METRICS).line.is_none());
    let l = parse_metrics(
        r#"{"line":{"steps":[{"id":"ready","count":341,"rate":null,"expected":null},{"id":"talking","count":1,"rate":{"rate":0.2,"lo":0.1,"hi":0.4,"n":20},"expected":0.068}],
            "sources":{"wave":0,"chat":1,"people":3},"math":{"perPaying":280,"reachable":361,"expectedPaying":1.3,"expectedSAR":7700,"assumed":true}}}"#,
    )
    .line
    .unwrap();
    assert_eq!((l.steps[0].count, l.steps[1].rate.as_ref().unwrap().n, l.steps[1].expected), (341, 20, Some(0.068)));
    assert_eq!((l.from_chat, l.from_people, l.reachable, l.assumed), (1, 3, 361, true));
    assert!((l.per_paying - 280.0).abs() < f64::EPSILON && (l.expected_sar - 7700.0).abs() < f64::EPSILON);
}

#[test]
fn edit_args_carry_the_text_as_one_entry_and_refuse_a_flag_for_an_id() {
    let args = super::scripts::edit_args(Path::new("/h"), "wa-ar@6", "-a\nb").unwrap();
    assert_eq!(args.last().unwrap(), "--body=LWEKYg==");
    assert!(super::scripts::edit_args(Path::new("/h"), "--body", "x").is_err());
    assert!(super::scripts::edit_args(Path::new("/h"), "wa-ar@6", "  ").is_err());
}
