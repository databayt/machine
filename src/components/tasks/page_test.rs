use serde_json::json;

use super::*;

#[test]
fn the_cleaner_keeps_the_checklist_and_the_direction_and_drops_what_runs() {
    let html = clean(
        r#"<ul class="contains-task-list fixed inset-0"><li class="task-list-item"><input type="checkbox" disabled="" checked="" onclick="x()"> done</li></ul>
        <p dir="auto">نص</p><input type="text" value="password"><img src="https://a.b/c.png" onerror="x()"><a href="javascript:x()">j</a><a href="https://github.com/databayt/kun/issues/1" class="issue-link">k</a>
        <script>x()</script><iframe src="https://a.b"></iframe><form action="/x"></form>"#,
    );
    assert!(html.contains(r#"class="contains-task-list""#) && html.contains("checked") && html.contains(r#"<p dir="auto">"#), "{html}");
    assert!(html.contains("https://a.b/c.png") && html.contains("https://github.com/databayt/kun/issues/1"), "{html}");
    for gone in ["fixed", "onclick", "onerror", "javascript", "script", "iframe", "form", r#"type="text""#] {
        assert!(!html.contains(gone), "{gone} in {html}");
    }
    assert_eq!(html.matches(r#"type="checkbox""#).count(), 2);
}

#[test]
fn label_text_follows_the_colour() {
    let light = |c: &str| label(&json!({ "name": "x", "color": c })).light;
    assert!(light("fbca04") && light("ededed"));
    assert!(!light("d93f0b") && !light("1d76db") && !light("5319e7"));
    assert_eq!(label(&json!({ "name": "x", "color": "red;}" })).color, "#ededed");
}

#[test]
fn neighbours_by_one_person_are_one_item() {
    let by = |login: &str| json!({ "login": login, "avatarUrl": "a" });
    let tag = |who: &str, at: &str| json!({ "__typename": "LabeledEvent", "createdAt": at, "actor": by(who), "label": { "name": at, "color": "ffffff" } });
    let commit = json!({ "__typename": "ReferencedEvent", "createdAt": "3", "actor": by("a"), "commit": { "abbreviatedOid": "abc", "messageHeadline": "m", "url": "u" } });
    let hidden = json!({ "__typename": "ReferencedEvent", "createdAt": "3", "actor": by("a"), "commit": null });
    let answer = json!({ "data": { "repository": { "issue": {
        "number": 7, "title": "t", "state": "CLOSED", "stateReason": "NOT_PLANNED", "author": null,
        "timelineItems": { "totalCount": 9, "nodes": [tag("a", "1"), tag("a", "2"), tag("b", "3"), commit, hidden, commit] },
    } } } });
    let p = page("kun", &answer).expect("an issue");
    assert_eq!((p.number, p.open, p.reason.as_str(), p.author.login.as_str(), p.earlier), (7, false, "NOT_PLANNED", "ghost", 3));
    assert_eq!(p.items.len(), 3);
    assert!(matches!(&p.items[0], PageItem::Labels { added, at, .. } if added.len() == 2 && at == "2"));
    assert!(matches!(&p.items[2], PageItem::Commits { commits, .. } if commits.len() == 2));
}

#[test]
fn no_such_issue_is_none() {
    assert!(page("kun", &json!({ "data": { "repository": { "issue": null } } })).is_none());
}

/// `cargo test --lib tasks::page -- --ignored --nocapture` prints one live issue (`ISSUE=kun#214`) as the page gets it.
#[tokio::test]
#[ignore = "reads GitHub"]
async fn live() {
    let which = std::env::var("ISSUE").unwrap_or_else(|_| "kun#214".to_owned());
    let (repo, number) = which.split_once('#').expect("repo#number");
    let p = read(repo, number.parse().expect("a number")).await.expect("the issue");
    println!("PAGE {}", serde_json::to_string(&p).expect("json"));
}
