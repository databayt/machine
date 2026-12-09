//! Linux: what the accessibility bus can be told to do: press an element's action, insert text at the caret,
//! pick a menu item by path, find the focused element, and hit-test a point. Async, like the bus; the blocking
//! wrappers are on `Atspi`.

use std::collections::VecDeque;

use atspi::{
    CoordType, ObjectRefOwned, Role, State,
    proxy::{accessible::AccessibleProxy, proxy_ext::ProxyExt},
};

use super::{
    backend::{BResult, BackendError},
    linux_atspi::{Conn, MAX_DEPTH, MAX_NODES, acc, kids},
    linux_roles::click_action,
    scale::Pt,
    windows_geom::same_title,
};

fn fail(what: &str, e: impl std::fmt::Display) -> BackendError {
    BackendError::Failed(format!("{what}: {e}"))
}

pub(super) async fn press_async(c: &Conn, r: &ObjectRefOwned) -> BResult<()> {
    let p = acc(c, r).await.ok_or_else(|| BackendError::NotFound("that element is gone".to_owned()))?;
    let all = p.proxies().await.map_err(|e| fail("the element did not answer", e))?;
    let action = all.action().await.map_err(|_| BackendError::Failed("that element offers no action to press".to_owned()))?;
    let names: Vec<String> = action.get_actions().await.map_err(|e| fail("the element did not answer", e))?.into_iter().map(|a| a.name).collect();
    let idx = click_action(&names).ok_or_else(|| BackendError::Failed("that element offers no action to press".to_owned()))?;
    if action.do_action(i32::try_from(idx).unwrap_or(0)).await.map_err(|e| fail("the action failed", e))? { Ok(()) } else { Err(BackendError::Failed("the app declined the action".to_owned())) }
}

pub(super) async fn insert_async(c: &Conn, r: &ObjectRefOwned, text: &str) -> BResult<()> {
    let p = acc(c, r).await.ok_or_else(|| BackendError::NotFound("that element is gone".to_owned()))?;
    let all = p.proxies().await.map_err(|e| fail("the element did not answer", e))?;
    let edit = all.editable_text().await.map_err(|_| BackendError::Failed("that element takes no text (it is not an editable field)".to_owned()))?;
    let reader = all.text().await.ok();
    let (caret, count) = match &reader {
        Some(t) => (t.caret_offset().await.unwrap_or(-1), t.character_count().await.unwrap_or(0)),
        None => (-1, 0),
    };
    let at = if caret < 0 { count } else { caret };
    let len = i32::try_from(text.chars().count()).unwrap_or(i32::MAX);
    if edit.insert_text(at, text, len).await.unwrap_or(false) {
        return Ok(());
    }
    let old = match &reader {
        Some(t) => t.get_text(0, count).await.unwrap_or_default(),
        None => String::new(),
    };
    if edit.set_text_contents(&format!("{old}{text}")).await.unwrap_or(false) { Ok(()) } else { Err(BackendError::Failed("the field refused the text".to_owned())) }
}

/// The first descendant of `from` (within `depth` levels) that `pick` accepts, breadth first.
pub(super) async fn find_async<F>(c: &Conn, from: &ObjectRefOwned, depth: usize, mut pick: F) -> Option<ObjectRefOwned>
where
    F: AsyncFnMut(&AccessibleProxy<'_>) -> bool,
{
    let mut queue: VecDeque<(ObjectRefOwned, usize)> = VecDeque::from([(from.clone(), 0)]);
    let mut seen = 0;
    while let Some((r, d)) = queue.pop_front() {
        seen += 1;
        if seen > MAX_NODES * 3 {
            return None;
        }
        if d > 0 && let Some(p) = acc(c, &r).await && pick(&p).await {
            return Some(r);
        }
        if d < depth {
            queue.extend(kids(c, &r).await.into_iter().filter(|k| !k.is_null()).map(|k| (k, d + 1)));
        }
    }
    None
}

pub(super) async fn menu_async(c: &Conn, window: &ObjectRefOwned, path: &[String]) -> BResult<()> {
    let bar = find_async(c, window, 6, async |p| p.get_role().await.is_ok_and(|r| r == Role::MenuBar)).await.ok_or_else(|| BackendError::NotFound("this app has no menu bar to read".to_owned()))?;
    let mut scope = bar;
    for (i, name) in path.iter().enumerate() {
        let item = find_async(c, &scope, 3, async |p| {
            p.get_role().await.is_ok_and(|r| matches!(r, Role::Menu | Role::MenuItem | Role::CheckMenuItem | Role::RadioMenuItem)) && p.name().await.is_ok_and(|n| same_title(&n, name))
        })
        .await
        .ok_or_else(|| BackendError::NotFound(format!("no menu item \"{name}\" at step {} of the path", i + 1)))?;
        press_async(c, &item).await?;
        if i + 1 < path.len() {
            tokio_sleep().await;
        }
        scope = item;
    }
    Ok(())
}

async fn tokio_sleep() {
    tokio::time::sleep(std::time::Duration::from_millis(250)).await;
}

pub(super) async fn focused_async(c: &Conn, window: &ObjectRefOwned) -> Option<ObjectRefOwned> {
    find_async(c, window, MAX_DEPTH, async |p| p.get_state().await.is_ok_and(|s| s.contains(State::Focused)) && !p.get_role().await.is_ok_and(|r| matches!(r, Role::Frame | Role::Window | Role::Dialog))).await
}

#[allow(clippy::cast_possible_truncation, reason = "a screen point is whole pixels well inside i32")]
pub(super) async fn at_point_async(c: &Conn, window: &ObjectRefOwned, at: Pt) -> Option<ObjectRefOwned> {
    let p = acc(c, window).await?;
    let comp = p.proxies().await.ok()?.component().await.ok()?;
    let hit = comp.get_accessible_at_point(at.x.round() as i32, at.y.round() as i32, CoordType::Screen).await.ok()?;
    (!hit.is_null()).then_some(hit)
}

