use super::{fact_lines, fresh_brief, leads_line, sprint_on};
use crate::calendar::civil::parse_day;

const DOC: &str = r#"{"sprints":[
 {"number":4,"sub":"sales.outreach","goal":{"en":"A sub goal"},"start":"2026-12-12","end":"2026-12-27"},
 {"number":3,"goal":{"en":"Old"},"start":"2026-12-06","end":"2026-12-12"},
 {"number":4,"goal":{"en":"Four lanes.","ar":"x"},"start":"2026-12-13","end":"2026-12-26"}]}"#;

fn day(d: &str) -> i64 {
    parse_day(d).unwrap()
}

#[test]
fn the_sprint_is_the_companys_and_never_a_sub_departments() {
    let s = sprint_on(DOC, day("2026-12-18")).unwrap();
    assert_eq!((s.number, s.goal.as_str(), s.days_left), (4, "Four lanes.", 8));
    assert_eq!(sprint_on(DOC, day("2026-12-12")).unwrap().number, 3);
    assert_eq!(sprint_on(DOC, day("2026-12-26")).unwrap().days_left, 0);
    assert!(sprint_on(DOC, day("2026-12-27")).is_none(), "a sub sprint still runs, the company has none");
    assert!(sprint_on("{", 0).is_none() && sprint_on("{}", 0).is_none());
}

#[test]
fn the_brief_names_the_sprint_of_today_whatever_the_file_says() {
    let old = "# Company brief\n\n## The Drive\nCash flow first.\n\n## Sprint\nSprint 2, November: First money.\nEpic in flight: E8.\n\n## Pilot\nAl-Ibda.\n\n## Why this film\nSprint: First money.";
    let now = fresh_brief(old, Some(DOC), day("2026-12-18"));
    assert_eq!(now, "# Company brief\n\n## The Drive\nCash flow first.\n\n## Sprint\nSprint 4, 2026-12-13 to 2026-12-26: Four lanes.\n\n## Pilot\nAl-Ibda.");
    let between = fresh_brief(old, Some(DOC), day("2027-01-05"));
    assert!(!between.contains("Sprint") && between.contains("Al-Ibda."), "{between}");
    assert_eq!(fresh_brief(old, None, 0), old);
    assert_eq!(fresh_brief(old, Some("{"), 0), old);
}

#[test]
fn every_agent_is_told_the_facts_and_the_leads() {
    let brief = "# Company brief\n\n## The Drive\nCash.\n\n## North Star\nPaying schools: 0 of 1.\n\n## Price\n24 SAR.\nMore.\n";
    assert_eq!(fact_lines(brief), ["- North Star: Paying schools: 0 of 1.", "- Price: 24 SAR."]);
    let team = r#"{"departments":["sales","tech","rnd"],"people":[{"name":"Ali","lead_of":["sales"]},{"name":"Osman","lead_of":["tech"]}]}"#;
    assert_eq!(leads_line(team).unwrap(), "- Department leads: sales: Ali; tech: Osman");
    let hidden = format!("x\n## Price\n24\u{202E} SAR\u{7} {}", "y".repeat(400));
    let line = &fact_lines(&hidden)[0];
    assert!(line.starts_with("- Price: 24 SAR y") && line.ends_with('…') && line.chars().count() <= 230, "{line}");
    assert!(leads_line("{").is_none() && fact_lines("").is_empty());
}
