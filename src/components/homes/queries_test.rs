use serde_json::json;

use super::queries::board;

#[test]
fn a_failed_part_keeps_the_others() {
    let b = board(&json!({
        "photos": { "error": "boom" },
        "posts": { "perDay": 5, "posted": [{ "ref": "K1", "views": 40 }, {}], "queue": [{ "ref": "K2", "state": "ready" }], "failure": null },
        "jobs": [
            { "key": "hermes:mkan-tiktok-stats", "state": "ok", "why": "fine", "actions": ["run", "pause"] },
            { "key": "gh:databayt/mkan/listing-images.yml", "state": "red", "why": "failed", "actions": ["run"] },
            { "key": "mkan-home-sweep", "state": "ok", "paused": true, "actions": ["run", "pause"] },
        ],
    }))
    .unwrap();
    assert_eq!(b.photos, None);
    assert_eq!(b.photos_error.as_deref(), Some("boom"));
    let posts = b.posts.unwrap();
    assert_eq!(
        (
            posts.per_day,
            posts.posted.len(),
            posts.queue.len(),
            posts.failure
        ),
        (5, 1, 1, None)
    );
    let names: Vec<&str> = b.jobs.iter().map(|j| j.name.as_str()).collect();
    assert_eq!(names, ["listing images", "tiktok stats", "home sweep"]);
    assert_eq!(
        (b.jobs[0].tone.as_str(), b.jobs[0].why.as_deref()),
        ("fail", Some("failed"))
    );
    assert_eq!(b.jobs[1].why, None);
    assert!(b.jobs[2].can_resume && !b.jobs[2].can_pause);
    assert_eq!(b.jobs_error, None);
}

#[test]
fn photos_are_read_defensively() {
    let b = board(&json!({ "photos": { "live": 3, "waiting": 9, "last": [{ "ref": "K7", "status": "live", "photos": 4 }, { "status": "x" }] } })).unwrap();
    let photos = b.photos.unwrap();
    assert_eq!(
        (
            photos.live,
            photos.waiting,
            photos.running,
            photos.homes.len()
        ),
        (3, 9, false, 1)
    );
    assert_eq!(photos.homes[0].urls, Vec::<String>::new());
    assert_eq!(b.posts_error.as_deref(), Some("no answer"));
    assert_eq!(b.jobs_error.as_deref(), Some("no answer"));
    assert_eq!(board(&json!({ "nothing": 1 })), None);
}
