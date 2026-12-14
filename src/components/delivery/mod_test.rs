use super::{actions::*, types::*, view::view_of};
use crate::network::api::{Api, ApiError};

const FIXTURE: &str = r#"{
  "generatedAt": "2026-12-15T10:00:00Z",
  "windowDays": 30,
  "futureField": { "ignored": true },
  "repos": [
    {
      "repo": "mkan", "flow": "pull-request", "extra": 1,
      "main": { "workflow": "ci", "state": "green", "since": "2026-12-01T08:00:00Z", "url": "https://github.com/databayt/mkan/actions/runs/1",
                "runs": 40, "passed": 38, "passRate": 0.95, "hoursRed": 2.5, "newThing": "x" },
      "pulls": { "merged": 12, "medianLines": 85, "over400": 0.08, "medianOpenToMergeMinutes": 190.5, "open": 2, "oldestOpenHours": 30,
                 "tiers": { "ship": 5, "show": 4, "ask": 2, "none": 1 } },
      "dora": { "source": "deployments", "deployments": 20, "perWeek": 4.7, "leadTimeHoursMedian": 3.2, "changeFailRate": 0.05,
                "recoveryHoursMedian": null, "reworkRate": 0.1 },
      "error": null
    },
    {
      "repo": "hogwarts", "flow": "main-only",
      "main": { "workflow": "ci", "state": "red", "since": "2026-12-15T07:00:00Z", "url": "https://github.com/databayt/hogwarts/actions/runs/9",
                "runs": 90, "passed": 70, "passRate": 0.78, "hoursRed": 11 },
      "pulls": { "merged": 0, "medianLines": null, "over400": null, "medianOpenToMergeMinutes": null, "open": 0, "oldestOpenHours": null,
                 "tiers": { "ship": 0, "show": 0, "ask": 0, "none": 0 } },
      "dora": null,
      "error": null
    },
    {
      "repo": "Atlas", "flow": "main-only",
      "main": { "workflow": null, "state": "none", "since": null, "url": null, "runs": 0, "passed": 0, "passRate": null, "hoursRed": 0 },
      "pulls": { "merged": 0, "medianLines": null, "over400": null, "medianOpenToMergeMinutes": null, "open": 0, "oldestOpenHours": null,
                 "tiers": { "ship": 0, "show": 0, "ask": 0, "none": 0 } },
      "dora": null,
      "error": "GitHub rate limit"
    }
  ]
}"#;

const NOW: u64 = 1_797_328_800; // 2026-12-15T10:00:00Z

struct Canned(Result<String, (u16, String)>);

impl Api for Canned {
    async fn get(&self, path: &str) -> Result<String, ApiError> {
        assert_eq!(path, "/api/machine/delivery");
        self.0.clone().map_err(|(status, body)| ApiError::Status { status, body })
    }

    async fn post(&self, _: &str, _: String) -> Result<String, ApiError> {
        unreachable!("the report is a GET")
    }
}

#[test]
fn the_fixture_parses_with_nulls_errors_and_unknown_fields() {
    let r: DeliveryReport = serde_json::from_str(FIXTURE).unwrap();
    assert_eq!(r.window_days, 30);
    assert_eq!(r.repos.len(), 3);
    let mkan = &r.repos[0];
    assert_eq!(mkan.flow, FlowKind::PullRequest);
    assert_eq!(mkan.main.state, MainState::Green);
    assert_eq!(mkan.pulls.tiers, Tiers { ship: 5, show: 4, ask: 2, none: 1 });
    let dora = mkan.dora.as_ref().unwrap();
    assert_eq!(dora.source, DoraSource::Deployments);
    assert_eq!(dora.recovery_hours_median, None);
    assert!(r.repos[1].dora.is_none());
    assert_eq!(r.repos[2].error.as_deref(), Some("GitHub rate limit"));
    assert_eq!(r.repos[2].main.state, MainState::None);
}

#[test]
fn a_repo_that_failed_may_leave_main_and_pulls_out() {
    let r: DeliveryReport = serde_json::from_str(r#"{"generatedAt":"t","windowDays":30,"repos":[{"repo":"x","flow":"main-only","error":"boom"}]}"#).unwrap();
    assert_eq!(r.repos[0].main.state, MainState::None);
    assert_eq!(r.repos[0].error.as_deref(), Some("boom"));
}

#[test]
fn red_repos_come_first_then_by_name_and_red_has_a_duration() {
    let v = view_of(serde_json::from_str(FIXTURE).unwrap(), NOW);
    let names: Vec<_> = v.repos.iter().map(|r| r.delivery.repo.as_str()).collect();
    assert_eq!(names, ["hogwarts", "Atlas", "mkan"]);
    assert_eq!(v.red, 1);
    assert_eq!(v.repos[0].red_for_hours, Some(3.0));
    assert_eq!(v.repos[1].red_for_hours, None);
    assert_eq!(v.repos[2].red_for_hours, None);
}

#[test]
fn red_without_a_readable_since_has_no_duration_and_the_future_is_zero() {
    let mut r: DeliveryReport = serde_json::from_str(FIXTURE).unwrap();
    r.repos[1].main.since = None;
    assert_eq!(view_of(r.clone(), NOW).repos[0].red_for_hours, None);
    r.repos[1].main.since = Some("2026-12-16T00:00:00Z".into());
    assert_eq!(view_of(r, NOW).repos[0].red_for_hours, Some(0.0));
}

#[test]
fn the_view_serializes_the_contract_row_flat_with_the_extra_field() {
    let v = view_of(serde_json::from_str(FIXTURE).unwrap(), NOW);
    let j = serde_json::to_value(&v).unwrap();
    assert_eq!(j["red"], 1);
    assert_eq!(j["repos"][0]["repo"], "hogwarts");
    assert_eq!(j["repos"][0]["flow"], "main-only");
    assert_eq!(j["repos"][0]["main"]["state"], "red");
    assert_eq!(j["repos"][0]["redForHours"], serde_json::json!(3.0));
}

#[tokio::test]
async fn a_good_answer_becomes_a_view() {
    let v = report_with(&Canned(Ok(FIXTURE.to_owned())), NOW).await.unwrap();
    assert_eq!(v.repos.len(), 3);
}

#[tokio::test]
async fn a_404_is_not_yet_and_other_failures_are_one_line() {
    let e = report_with(&Canned(Err((404, "nope".into()))), NOW).await.unwrap_err();
    assert!(matches!(e, DeliveryError::NotYet));
    assert_eq!(e.to_string(), "Delivery numbers are not available yet");
    let e = report_with(&Canned(Err((500, "line one\nline two".into()))), NOW).await.unwrap_err().to_string();
    assert_eq!(e, "kun answered 500");
    let e = report_with(&Canned(Ok("not json".into())), NOW).await.unwrap_err().to_string();
    assert!(!e.is_empty() && !e.contains('\n'), "{e}");
}
