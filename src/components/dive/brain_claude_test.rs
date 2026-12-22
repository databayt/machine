/// The real Claude on a made-up screen: nothing on this computer is read or touched. Run by hand.
#[tokio::test]
#[ignore = "uses the person's Claude plan"]
async fn the_real_planner_answers_in_commands() {
    use crate::dive::{brain::{Brain as _, Question}, line::Feed, prompt};
    let mut c = super::Claude::start(&prompt::system()).unwrap();
    // `KUN_IDLE=290`: does a planner that waited that long still answer.
    let idle = std::env::var("KUN_IDLE").ok().and_then(|s| s.parse().ok()).unwrap_or(6);
    tokio::time::sleep(std::time::Duration::from_secs(idle)).await;
    let scenes = [
        (Some("افتح TextEdit واكتب فيه: مرحبا"), prompt::Scene { front: Some("Finder".into()), ..Default::default() }, vec![]),
        (None, prompt::Scene { app: Some("TextEdit".into()), front: None, list: "#0 Window \"Untitled\"\n#1 TextArea \"\"\n#2 Button \"Bold\"".into() }, vec!["open \"TextEdit\": done".to_owned()]),
        (None, prompt::Scene { app: Some("TextEdit".into()), front: None, list: "#0 Window \"Untitled\"\n#1 TextArea \"مرحبا\"\n#2 Button \"Bold\"".into() }, vec!["type #1: done".to_owned()]),
    ];
    for (task, scene, results) in scenes {
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        let start = std::time::Instant::now();
        c.ask(Question { text: prompt::turn(task, &scene, &results), picture: None }, tx).await.unwrap();
        let mut feed = Feed::default();
        let mut lines = Vec::new();
        while let Some(t) = rx.recv().await {
            lines.extend(feed.push(&t));
        }
        lines.extend(feed.finish());
        eprintln!("{:?} {lines:?}", start.elapsed());
        assert!(!lines.is_empty() && lines.iter().all(Result::is_ok), "{lines:?}");
    }
}
