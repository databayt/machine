//! The background tools: one granted app at a time, aimed at a window, an element or a point, without the
//! pointer or the focus. The app must be granted; an `element_index` must be in the window's latest snapshot.

use serde_json::json;

use super::{
    args::Args,
    backend::{AppInfo, Button, Element, Target, WindowInfo},
    config::BATCH_MAX,
    encode::{cropped, encode, resized},
    exec::{Done, Executor, Partial, Step},
    gate,
    protocol::{Content, ErrorCode, Fail},
    review::{Act, Place},
    scale::{Geometry, Pt, f, fit, px, whole},
};

const BATCHABLE: [&str; 6] = ["app_click", "app_type", "app_key", "app_scroll", "app_drag", "app_menu"];
const LINES_MAX: usize = 150;

#[allow(clippy::unnecessary_wraps, reason = "every action returns a Step; this is the plain-text one")]
fn ok(text: impl Into<String>) -> Step {
    Ok(vec![Content::text(text)])
}

/// A title as one line: a line break in it would look like a row of the list.
pub(super) fn one_line(title: &str) -> String {
    title.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn describe(e: &Element, geo: &Geometry) -> String {
    let at = geo.global_to_image(Pt { x: e.frame[0] + e.frame[2] / 2.0, y: e.frame[1] + e.frame[3] / 2.0 });
    let place = at.map_or(String::new(), |p| format!(" at ({}, {})", p.x.round(), p.y.round()));
    let sub = e.subrole.as_deref().map_or(String::new(), |s| format!("/{s}"));
    format!("[{}] {}{sub} \"{}\"{}{place}", e.index, e.role, one_line(&e.title), if e.is_password { " (password)" } else { "" })
}

fn listing(elements: &[&Element], geo: &Geometry) -> String {
    let mut lines: Vec<String> = elements.iter().take(LINES_MAX).map(|e| describe(e, geo)).collect();
    if elements.len() > LINES_MAX {
        lines.push(format!("... {} more: narrow it with app_ax_find", elements.len() - LINES_MAX));
    }
    lines.join("\n")
}

fn inside(e: &Element, p: Pt) -> bool {
    p.x >= e.frame[0] && p.y >= e.frame[1] && p.x <= e.frame[0] + e.frame[2] && p.y <= e.frame[1] + e.frame[3]
}

impl Executor {
    pub(super) async fn app_batch(&self, token: &str, args: &Args) -> Done {
        let app = args.str("app")?.to_owned();
        let mut out: Vec<Content> = Vec::new();
        for (n, (name, mut a)) in args.steps("actions", BATCH_MAX)?.into_iter().enumerate() {
            if !BATCHABLE.contains(&name.as_str()) {
                return Err(Partial { content: out, fail: Fail::bad(format!("step {}: {name} cannot run in a batch", n + 1)) });
            }
            a = a.with("app", json!(app));
            if let Some(w) = args.get("window_id") {
                a = a.with("window_id", w.clone());
            }
            match self.app(token, &name, &a).await {
                Ok(c) => out.extend(c),
                Err(fail) => return Err(Partial { content: out, fail: Fail::new(fail.code, format!("step {} ({name}): {}", n + 1, fail.message)) }),
            }
        }
        Ok(out)
    }

    pub(super) async fn app(&self, token: &str, name: &str, args: &Args) -> Step {
        let app = self.granted_app(token, args).await?;
        if name == "app_list_windows" {
            let id = app.id.clone();
            let wins = self.be(move |b| b.list_windows(&id)).await?;
            return ok(serde_json::to_string(&wins).unwrap_or_default());
        }
        if name == "app_key" {
            let keys = args.str("text")?.to_owned();
            self.with(token, |s| gate::check_combos(s, &keys))?;
            self.guard_secure().await?;
            // One at a time: `Tab Return` moves the focus before Return lands on it.
            for c in keys.split_whitespace().map(str::to_owned) {
                self.review(token, &app, Place::App, &Act::Key(c.clone())).await?;
                let id = app.id.clone();
                self.act(token, move |b| b.app_key(&id, &c)).await?;
            }
            return ok("Sent.");
        }
        if name == "app_menu" {
            let (id, path) = (app.id.clone(), args.strings("path")?);
            self.review(token, &app, Place::App, &Act::Menu(path.clone())).await?;
            self.act(token, move |b| b.press_menu(&id, &path)).await?;
            return ok("Chosen.");
        }
        if name == "app_focus" {
            self.act(token, move |b| b.focus_app(&app)).await?;
            return ok("In front.");
        }
        let win = self.window(&app, args).await?;
        match name {
            "app_screenshot" => self.app_screenshot(token, &win, args).await,
            "app_ax_find" => self.app_ax_find(token, &win, args).await,
            "app_zoom" => self.app_zoom(token, &win, args).await,
            "app_click" => {
                let target = self.aim(token, &win, args, false)?;
                let button = match args.opt_str("button")? {
                    None | Some("left") => Button::Left,
                    Some("right") => Button::Right,
                    Some("middle") => Button::Middle,
                    Some(o) => return Err(Fail::bad(format!("button must be left, right or middle, not {o}"))),
                };
                let count = u8::try_from(args.opt_u64("count")?.unwrap_or(1).clamp(1, 3)).unwrap_or(1);
                self.review(token, &app, Place::Window(win.id), &Act::Press { target, button }).await?;
                self.act(token, move |b| b.app_click(win.id, target, button, count)).await?;
                ok("Clicked.")
            }
            "app_type" => {
                let target = self.aim(token, &win, args, true)?;
                self.guard_secure().await?;
                self.guard_password(token, &app, &win, target).await?;
                let text = args.str("text")?.to_owned();
                self.review(token, &app, Place::Window(win.id), &Act::Text { target, text: text.clone() }).await?;
                self.act(token, move |b| b.app_type(win.id, target, &text)).await?;
                ok("Typed.")
            }
            "app_scroll" => {
                let target = self.aim(token, &win, args, true)?;
                let n = i32::try_from(whole(args.f64("scroll_amount")?.clamp(0.0, 100.0).round())).unwrap_or(0);
                let (dx, dy) = match args.str("scroll_direction")? {
                    "up" => (0, -n),
                    "down" => (0, n),
                    "left" => (-n, 0),
                    "right" => (n, 0),
                    o => return Err(Fail::bad(format!("scroll_direction must be up, down, left or right, not {o}"))),
                };
                self.act(token, move |b| b.app_scroll(win.id, target, dx, dy)).await?;
                ok("Scrolled.")
            }
            _ => {
                let geo = self.window_shot(token, &win)?;
                let (from, to) = (geo.image_to_global(args.pair("start_coordinate")?)?, geo.image_to_global(args.pair("coordinate")?)?);
                self.review(token, &app, Place::Window(win.id), &Act::Drop(to)).await?;
                self.act(token, move |b| b.app_drag(win.id, from, to)).await?;
                ok("Dragged.")
            }
        }
    }

    async fn guard_secure(&self) -> Result<(), Fail> {
        if self.be(|b| Ok(b.secure_input_active())).await? {
            return Err(Fail::new(ErrorCode::SecureInputActive, "macOS Secure Input is on (a password field somewhere has the keyboard); typing is refused"));
        }
        Ok(())
    }

    async fn guard_password(&self, token: &str, app: &AppInfo, win: &WindowInfo, target: Target) -> Result<(), Fail> {
        match target {
            Target::Element(i) => self.with(token, |s| gate::check_element(s, win.id, i).and_then(|e| gate::check_not_password(Some(e)))),
            // Both what was listed, where the window stood then, and what is there now.
            Target::Point(p) => {
                self.with(token, |s| {
                    let then = s.snapped_at.get(&win.id).map_or(p, |o| Pt { x: p.x - win.frame[0] + o.x, y: p.y - win.frame[1] + o.y });
                    let hit = s.snapshots.get(&win.id).and_then(|t| t.iter().filter(|e| inside(e, then)).find(|e| e.is_password));
                    gate::check_not_password(hit)
                })?;
                let (id, w) = (app.id.clone(), win.id);
                let now = self.be(move |b| b.look(&id, Some(w), target)).await?;
                gate::check_not_password(now.as_ref())
            }
            Target::Focused => {
                let id = app.id.clone();
                let focused = self.be(move |b| b.focused_element(&id)).await?;
                gate::check_not_password(focused.as_ref())
            }
        }
    }

    /// The last picture of the window, placed where the window is now: a click follows a window that was moved. One
    /// that was resized drew itself anew, so its picture is refused.
    fn window_shot(&self, token: &str, win: &WindowInfo) -> Result<Geometry, Fail> {
        let geo = self.with(token, |s| s.window_shots.get(&win.id).copied()).ok_or_else(|| Fail::bad("take an app_screenshot of this window first: coordinates are pixels of that picture"))?;
        geo.follow(win.frame).ok_or_else(|| Fail::new(ErrorCode::ScreenChanged, "the window changed its size since the last picture, so nothing was done; take a new picture first"))
    }

    /// The window the call is about: `window_id` if given (it must be the app's), else its main window.
    async fn window(&self, app: &AppInfo, args: &Args) -> Result<WindowInfo, Fail> {
        let id = app.id.clone();
        let wins = self.be(move |b| b.list_windows(&id)).await?;
        match args.opt_u64("window_id")? {
            Some(w) => wins.into_iter().find(|x| x.id == w).ok_or_else(|| Fail::new(ErrorCode::AxWindowUnresolvable, format!("window {w} is not a window of {}: see app_list_windows", app.name))),
            None => wins
                .iter()
                .find(|w| w.main && w.on_screen)
                .or_else(|| wins.iter().find(|w| w.on_screen))
                .or(wins.first())
                .cloned()
                .ok_or_else(|| Fail::new(ErrorCode::AxWindowUnresolvable, format!("{} has no window to work with", app.name))),
        }
    }

    /// Where an action lands: exactly one of `element_index`, `coordinate`, `target: "focused"`.
    fn aim(&self, token: &str, win: &WindowInfo, args: &Args, focused_default: bool) -> Result<Target, Fail> {
        let given = ["element_index", "coordinate", "target"].iter().filter(|k| args.has(k)).count();
        if given > 1 {
            return Err(Fail::bad("aim with only one of element_index, coordinate, target"));
        }
        if let Some(i) = args.opt_u64("element_index")? {
            let i = u32::try_from(i).map_err(|_| Fail::bad("element_index is too large"))?;
            self.with(token, |s| gate::check_element(s, win.id, i).map(|_| ()))?;
            return Ok(Target::Element(i));
        }
        if args.has("coordinate") {
            return Ok(Target::Point(self.window_shot(token, win)?.image_to_global(args.pair("coordinate")?)?));
        }
        match args.opt_str("target")? {
            Some("focused") => Ok(Target::Focused),
            None if focused_default => Ok(Target::Focused),
            Some(o) => Err(Fail::bad(format!("target must be \"focused\", not {o}"))),
            None => Err(Fail::bad("aim with element_index, coordinate or target: \"focused\"")),
        }
    }

    async fn app_screenshot(&self, token: &str, win: &WindowInfo, args: &Args) -> Step {
        let w = win.id;
        let (img, info) = self.be(move |b| b.capture_window(w)).await?;
        let (tree, note) = match self.be(move |b| b.ax_tree(w)).await {
            Ok(t) => (t, String::new()),
            Err(e) => (Vec::new(), format!("\n(element list unavailable: {})", e.message)),
        };
        let scale = f(img.width()) / info.frame[2].max(1.0);
        let mut geo = Geometry::of_capture(Pt { x: info.frame[0], y: info.frame[1] }, (info.frame[2], info.frame[3]), scale);
        if let Some(k) = args.opt_f64("scale")? {
            let k = k.clamp(0.1, 1.0);
            geo.image = (px(f(geo.image.0) * k).max(1), px(f(geo.image.1) * k).max(1));
        }
        let content = encode(&resized(img, geo.image))?;
        let rows = listing(&tree.iter().collect::<Vec<_>>(), &geo);
        self.with(token, |s| {
            s.window_shots.insert(w, geo);
            s.snapshots.insert(w, tree);
            s.snapped_at.insert(w, geo.origin);
        });
        Ok(vec![Content::text(format!("{} - {}: {} x {} pixels.\n{rows}{note}", info.app, info.title, geo.image.0, geo.image.1)), content])
    }

    async fn app_ax_find(&self, token: &str, win: &WindowInfo, args: &Args) -> Step {
        let w = win.id;
        let tree = self.be(move |b| b.ax_tree(w)).await?;
        let (role, title) = (args.opt_str("role")?.map(str::to_lowercase), args.opt_str("title_contains")?.map(str::to_lowercase));
        let geo = self.with(token, |s| s.window_shots.get(&w).copied()).and_then(|g| g.follow(win.frame)).unwrap_or_else(|| Geometry::of_capture(Pt { x: win.frame[0], y: win.frame[1] }, (win.frame[2], win.frame[3]), 1.0));
        let hits: Vec<&Element> = tree
            .iter()
            .filter(|e| role.as_ref().is_none_or(|r| e.role.to_lowercase().contains(r.as_str())))
            .filter(|e| title.as_ref().is_none_or(|t| e.title.to_lowercase().contains(t.as_str())))
            .collect();
        let text = if hits.is_empty() { "Nothing matches.".to_owned() } else { listing(&hits, &geo) };
        self.with(token, |s| {
            s.snapped_at.insert(w, Pt { x: win.frame[0], y: win.frame[1] });
            s.snapshots.insert(w, tree.clone());
        });
        ok(text)
    }

    async fn app_zoom(&self, token: &str, win: &WindowInfo, args: &Args) -> Step {
        let (geo, region) = (self.window_shot(token, win)?, args.region("region")?);
        let w = win.id;
        let (img, _) = self.be(move |b| b.capture_window(w)).await?;
        let part = cropped(&img, geo.region_to_crop(region, img.dimensions())?);
        let size = fit(part.dimensions());
        Ok(vec![encode(&resized(part, size))?])
    }
}
