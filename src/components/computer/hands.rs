//! The way in for Kun's own loop (`dive`): the same tools, the same rules and the same Stop as an agent's run, without
//! the socket. Each request of the person is one run with its own token; dropping the handle ends it.

use std::sync::Arc;

use serde_json::{Value, json};
use tauri::{AppHandle, Manager as _, Runtime};

use super::{
    backend::Element,
    exec::Executor,
    exec_app::one_line,
    protocol::{Content, ErrorCode, Fail, Request, Response},
};
use crate::{
    door::bus::{Bus, RunGuard, RunRecord},
    driver::{DriverKind, PermissionMode},
    model::Brain,
};

/// One thing in a window, as the planner's list needs it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Item {
    pub n: u32,
    pub role: String,
    pub subrole: Option<String>,
    /// On one line, whatever the app put in it.
    pub name: String,
    pub password: bool,
}

pub struct Hands {
    exec: Arc<Executor>,
    run: RunGuard,
}

impl Hands {
    /// A new run for one request. `None` when the feature is not running or the system gives no random bytes.
    #[must_use]
    pub fn new<R: Runtime>(app: &AppHandle<R>) -> Option<Self> {
        let exec = Arc::clone(app.try_state::<Arc<Executor>>()?.inner());
        Self::over(exec, crate::door::bus::global())
    }

    fn over(exec: Arc<Executor>, bus: &Bus) -> Option<Self> {
        // Private: nobody chose a chat for this request, so it may hold anything.
        let rec = RunRecord { job_id: "dive".into(), root_job: "dive".into(), private: true, mode: PermissionMode::Auto, driver: DriverKind::Claude, route: Brain::Claude, locked: None, cwd: String::new(), settings: None, depth: 0 };
        Some(Self { run: bus.register(rec)?, exec })
    }

    /// One tool call, through every rule.
    ///
    /// # Errors
    /// The refusal or failure, with the sentence the planner reads.
    pub async fn call(&self, tool: &str, args: Value) -> Result<Vec<Content>, Fail> {
        let r: Response = self.exec.handle(Request { token: self.run.token().to_owned(), tool: tool.to_owned(), args }).await;
        if r.ok { Ok(r.content) } else { Err(r.error.unwrap_or_else(|| Fail::new(ErrorCode::Failed, "it failed and did not say why"))) }
    }

    /// The name of the app the person has in front. Kun itself does not count.
    pub async fn front(&self) -> Option<String> {
        self.exec.be(|b| b.frontmost_app()).await.ok().flatten().filter(|a| !a.is_self).map(|a| a.name)
    }

    /// The window of an app to work in: its main one, if it shows any.
    pub async fn window(&self, app: &str) -> Option<u64> {
        let content = self.call("app_list_windows", json!({ "app": app })).await.ok()?;
        let Some(Content::Text { text }) = content.first() else { return None };
        let all: Vec<Value> = serde_json::from_str(text).ok()?;
        let shown = || all.iter().filter(|w| w["on_screen"] == true);
        shown().find(|w| w["main"] == true).or_else(|| shown().next()).or(all.first())?["id"].as_u64()
    }

    /// What the last look at a window found. The numbers are the ones an action takes.
    #[must_use]
    pub fn items(&self, window: u64) -> Vec<Item> {
        self.exec.with(self.run.token(), |s| {
            let item = |e: &Element| Item { n: e.index, role: e.role.clone(), subrole: e.subrole.clone(), name: one_line(&e.title), password: e.is_password };
            s.snapshots.get(&window).map(|t| t.iter().map(item).collect()).unwrap_or_default()
        })
    }

    /// Ends this run in the middle of whatever it does.
    pub fn stop(&self) {
        self.exec.stop(self.run.token());
    }

    #[must_use]
    pub fn stopped(&self) -> bool {
        self.exec.with(self.run.token(), |s| s.halt.stopped())
    }
}

/// A desktop that is not there, for the tests of the loop: the real rules, a fake system and a person who says `yes`.
#[cfg(test)]
pub(crate) struct TestDesk {
    pub(crate) hands: Arc<Hands>,
    fake: Arc<super::fake::Fake>,
}

#[cfg(test)]
impl TestDesk {
    pub(crate) fn new(yes: bool) -> Self {
        let fake = Arc::new(super::fake::Fake::default());
        let bus = Bus::default();
        let person = Arc::new(super::fake_person::OnlyApps { actions: yes });
        let exec = Executor::new(bus.clone(), fake.clone(), person, |_| {});
        Self { hands: Arc::new(Hands::over(exec, &bus).expect("random bytes")), fake }
    }

    /// What reached the system, looks left out.
    pub(crate) fn acted(&self) -> Vec<String> {
        self.fake.calls().into_iter().filter(|c| !c.starts_with("capture")).collect()
    }

    pub(crate) fn permissions_off(&self) {
        self.fake.set_permissions(false, false);
    }

    pub(crate) fn button(&self, name: &str) {
        self.fake.set_tree(vec![super::fake::el(2, "AXButton", name, [120.0, 110.0, 60.0, 20.0], false)]);
    }
}
