use super::*;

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
    assert_eq!(t.rows.len(), 3, "no company id and an unknown kind are dropped");
    assert_eq!(t.rows[1].kind, "reply");
    assert_eq!(t.rows[1].why_ar, "سأل عن السعر");
    assert!((t.rows[1].priority - 90.0).abs() < f64::EPSILON);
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
    assert!(s.today.rows.is_empty() && s.wave.is_none() && s.metrics.stages.is_empty());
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
fn the_newest_proposal_wins() {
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
    let w = s.wave.unwrap();
    assert_eq!(w.wave, "w2");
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
    assert_eq!(args, ["--dir", "/h", "exec", "tsx", "scripts/funnel/next-wave.ts", "--approve", "w2", "--by", "osman"]);
    assert!(approve_args(Path::new("/h"), "w2; rm", "osman").is_err());
    assert!(approve_args(Path::new("/h"), "w2", "Bad Login").is_err());
}

#[test]
fn tail_keeps_the_end() {
    assert_eq!(tail("  short  ", 10), "short");
    assert_eq!(tail("abcdefghij", 3), "hij");
}
