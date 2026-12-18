//! What the planner sees at the start of a turn: the items of the window it works in, and a picture when they are not
//! enough.

use std::time::Duration;

use serde_json::json;
use tokio::time::sleep;

use super::{
    prompt::{Scene, changes, items},
    line::Line,
    session::{Session, update},
    types::Phase,
};
use crate::computer::Content;

impl Session<'_> {
    /// The state for the next turn. A list the planner already has is sent as its changes.
    pub(super) async fn look(&mut self) -> (Scene, Option<(String, String)>) {
        let part = self.find.is_some();
        let (mut scene, picture) = self.see().await;
        let had = self.shown.take();
        // After a list that `find` cut short, or none, the next one is whole again.
        if let Some(w) = self.window.filter(|_| !part && scene.list.starts_with('#')) {
            let short = had.filter(|(of, _)| *of == w).and_then(|(_, had)| changes(&had, &scene.list));
            self.shown = Some((w, scene.list.clone()));
            if let Some(s) = short {
                scene.list = s;
            }
        }
        (scene, picture)
    }

    /// What is there. A picture goes along when the planner asked for one or the list says nothing.
    async fn see(&mut self) -> (Scene, Option<(String, String)>) {
        let Some(app) = self.app.clone() else {
            return (Scene { front: self.hands.front().await, ..Scene::default() }, None);
        };
        let mut scene = Scene { app: Some(app.clone()), ..Scene::default() };
        let (find, picture) = (self.find.take(), std::mem::take(&mut self.picture));
        self.window = self.hands.window(&app).await;
        let Some(window) = self.window else {
            "(it shows no window)".clone_into(&mut scene.list);
            return (scene, None);
        };
        let args = json!({ "app": app, "window_id": window });
        if !picture {
            if self.hands.call("app_ax_find", args.clone()).await.is_ok() {
                scene.list = items(&self.hands.items(window), find.as_deref());
            }
            if find.is_some() || scene.list.lines().count() > 1 {
                return (scene, None);
            }
        }
        match self.hands.call("app_screenshot", args).await {
            Ok(c) => {
                scene.list = items(&self.hands.items(window), None);
                let picture = c.into_iter().find_map(|c| if let Content::Image { data, mime } = c { Some((data, mime)) } else { None });
                (scene, picture)
            }
            Err(f) => {
                scene.list = format!("(the window could not be read: {})", f.message);
                (scene, None)
            }
        }
    }

    /// When the person typed, clicked or scrolled in the app Kun works in a moment ago, waits until they stop and says
    /// why the command did not run: what Kun saw may be gone.
    pub(super) async fn give_way(&self, line: &Line) -> Option<String> {
        let since = self.touched?;
        let quiet = |d: Option<Duration>| d.is_none_or(|d| d >= QUIET);
        if matches!(line, Line::Look | Line::Find(_) | Line::Wait(_) | Line::Say(_) | Line::Done(_) | Line::Fail(_)) || quiet(since()) || self.hands.front().await != self.app {
            return None;
        }
        (self.emit)(update(Phase::Acting, String::new()));
        while !quiet(since()) && !self.hands.stopped() {
            sleep(Duration::from_millis(100)).await;
        }
        Some("the person was using this app, so it did not run; look at the state again".to_owned())
    }
}

/// How long the person's hands must rest before Kun goes on.
const QUIET: Duration = Duration::from_millis(1500);
