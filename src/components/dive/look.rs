//! What the planner sees at the start of a turn: the items of the window it works in, and a picture when they are not
//! enough.

use serde_json::json;

use super::{
    prompt::{Scene, items},
    session::Session,
};
use crate::computer::Content;

impl Session<'_> {
    /// The state for the next turn. A picture goes along when the planner asked for one or the list says nothing.
    pub(super) async fn look(&mut self) -> (Scene, Option<(String, String)>) {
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
}
