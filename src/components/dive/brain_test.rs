use std::time::Instant;

use super::{Question, start};
use crate::{
    computer::Item,
    dive::{
        prompt::{Scene, changes, items, turn},
        types::Planner,
    },
};

/// A window of 150 items in which one box is ticked a turn: what a turn costs with the whole list, and with its
/// changes. Made up; nothing on this computer is read or touched.
async fn pace(planner: Planner) {
    const TURNS: u32 = 6;
    for short in [false, true] {
        let mut b = start(planner).await.unwrap();
        let mut had = String::new();
        let (mut times, mut sent, mut right) = (Vec::new(), 0, 0);
        for n in 0..TURNS {
            let name = |i: u32| if i < n { format!("Box {i}, ticked") } else { format!("Box {i}, not ticked, of the settings of this window") };
            let all: Vec<Item> = (0..150).map(|i| Item { n: i, role: "AXCheckBox".into(), subrole: None, name: name(i), password: false }).collect();
            let now = items(&all, None);
            let list = if short && n > 0 { changes(&had, &now).unwrap() } else { now.clone() };
            had = now;
            let scene = Scene { app: Some("Settings".into()), front: None, list };
            let results = if n == 0 { vec![] } else { vec![format!("click #{}: done", n - 1)] };
            let text = turn((n == 0).then_some("Tick the boxes 0 to 20 in order. Write exactly one click a turn, then stop and wait for the new state."), &scene, &results);
            sent += text.len();
            let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
            let at = Instant::now();
            b.ask(Question { text, picture: None }, tx).await.unwrap();
            times.push(at.elapsed().as_millis());
            let mut said = String::new();
            while let Some(s) = rx.recv().await {
                said.push_str(&s);
            }
            right += u32::from(said.trim() == format!("click #{n}"));
        }
        println!("{planner:?} {}: {sent} letters sent, {right}/{TURNS} right, ms {times:?}", if short { "changes" } else { "whole" });
    }
}

#[tokio::test]
#[ignore = "uses the person's Claude plan"]
async fn pace_of_claude() {
    pace(Planner::Claude).await;
}

#[tokio::test]
#[ignore = "uses the person's ChatGPT plan"]
async fn pace_of_chatgpt() {
    pace(Planner::Chatgpt).await;
}
