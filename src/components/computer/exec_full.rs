//! The full-screen tools: the real pointer and keyboard, on the screen the person sees. Before every input
//! action (each step of a batch too) full control must still be on and the app in front must be allowed.

use std::time::Duration;

use image::RgbaImage;

use super::{
    args::Args,
    backend::{AppInfo, Button, DisplayInfo, Target},
    config::{BATCH_MAX, HOLD_MAX, WAIT_MAX},
    encode::{cropped, encode, resized},
    exec::{Done, Executor, Partial, Step},
    gate,
    protocol::{Content, ErrorCode, Fail},
    review::{Act, Place},
    scale::{Geometry, Pt, f, fit},
    tools::{self, Tier},
};

const SCROLL_MAX: f64 = 100.0;

fn mods(args: &Args) -> Result<Vec<String>, Fail> {
    Ok(args.opt_str("text")?.map(|t| t.split(|c: char| c == '+' || c.is_whitespace()).filter(|m| !m.is_empty()).map(str::to_owned).collect()).unwrap_or_default())
}

#[allow(clippy::unnecessary_wraps, reason = "every action returns a Step; this is the plain-text one")]
fn ok(text: impl Into<String>) -> Step {
    Ok(vec![Content::text(text)])
}

impl Executor {
    /// A batch: each step is one tool; the first refusal stops it and returns what was produced so far.
    pub(super) async fn full_batch(&self, token: &str, args: &Args) -> Done {
        let steps = args.steps("actions", BATCH_MAX)?;
        let mut out: Vec<Content> = Vec::new();
        for (n, (name, a)) in steps.into_iter().enumerate() {
            if !tools::find(&name).is_some_and(|t| t.tier == Tier::Full && t.name != "computer_batch") {
                return Err(Partial { content: out, fail: Fail::bad(format!("step {}: {name} cannot run in a batch", n + 1)) });
            }
            match self.full(token, &name, &a).await {
                Ok(c) => out.extend(c),
                Err(fail) => return Err(Partial { content: out, fail: Fail::new(fail.code, format!("step {} ({name}): {}", n + 1, fail.message)) }),
            }
        }
        Ok(out)
    }

    pub(super) async fn full(&self, token: &str, name: &str, args: &Args) -> Step {
        match name {
            "screenshot" => self.screenshot(token).await,
            "zoom" => self.zoom(token, args).await,
            "cursor_position" => self.cursor_position(token).await,
            "switch_display" => self.switch_display(token, args).await,
            "wait" => {
                let secs = args.f64("duration")?;
                let d = Duration::try_from_secs_f64(secs).map_err(|_| Fail::bad("duration must be a number of seconds, zero or more"))?;
                tokio::time::sleep(d.min(WAIT_MAX)).await;
                ok("Waited.")
            }
            _ => self.input(token, name, args).await,
        }
    }

    /// Full control still on, and an allowed app in front. Returns that app.
    async fn guard_input(&self, token: &str) -> Result<AppInfo, Fail> {
        if !self.with(token, |s| s.full_control) {
            return Err(Fail::new(ErrorCode::FullControlRequired, "full control was released or taken away: call request_full_control again"));
        }
        let front = self.be(|b| b.frontmost_app()).await?;
        self.with(token, |s| gate::check_frontmost(s, front.as_ref()))?;
        front.ok_or_else(|| Fail::new(ErrorCode::FrontmostNotGranted, "no app is in front"))
    }

    /// Typing must not reach Secure Input or a password field.
    async fn guard_typing(&self, front: &AppInfo, check_field: bool) -> Result<(), Fail> {
        if self.be(|b| Ok(b.secure_input_active())).await? {
            return Err(Fail::new(ErrorCode::SecureInputActive, "macOS Secure Input is on (a password field somewhere has the keyboard); typing is refused"));
        }
        if check_field {
            let id = front.id.clone();
            let focused = self.be(move |b| b.focused_element(&id)).await?;
            gate::check_not_password(focused.as_ref())?;
        }
        Ok(())
    }

    fn shot(&self, token: &str) -> Result<Geometry, Fail> {
        self.with(token, |s| s.shot).ok_or_else(|| Fail::bad("take a screenshot first: coordinates are pixels of your latest screenshot"))
    }

    fn point(&self, token: &str, args: &Args, key: &str) -> Result<Pt, Fail> {
        self.shot(token)?.image_to_global(args.pair(key)?)
    }

    async fn input(&self, token: &str, name: &str, args: &Args) -> Step {
        let front = self.guard_input(token).await?;
        match name {
            "left_click" | "right_click" | "middle_click" | "double_click" | "triple_click" => {
                let (button, count) = match name {
                    "right_click" => (Button::Right, 1),
                    "middle_click" => (Button::Middle, 1),
                    "double_click" => (Button::Left, 2),
                    "triple_click" => (Button::Left, 3),
                    _ => (Button::Left, 1),
                };
                let (at, held) = (self.point(token, args, "coordinate")?, mods(args)?);
                self.review(token, &front, Place::Front, &Act::Press { target: Target::Point(at), button }).await?;
                self.act(token, move |b| b.click(at, button, count, &held)).await?;
                ok("Clicked.")
            }
            "left_click_drag" => {
                let to = self.point(token, args, "coordinate")?;
                let from = if args.has("start_coordinate") { self.point(token, args, "start_coordinate")? } else { self.be(|b| b.pointer_position()).await? };
                self.review(token, &front, Place::Front, &Act::Drop(to)).await?;
                self.act(token, move |b| b.drag(from, to)).await?;
                ok("Dragged.")
            }
            "mouse_move" => {
                let to = self.point(token, args, "coordinate")?;
                self.act(token, move |b| b.pointer_move(to)).await?;
                ok("Moved.")
            }
            "left_mouse_down" | "left_mouse_up" => {
                let down = name == "left_mouse_down";
                // A press at each end: letting go is where a button fires.
                let at = self.be(|b| b.pointer_position()).await?;
                self.review(token, &front, Place::Front, &Act::Press { target: Target::Point(at), button: Button::Left }).await?;
                self.with(token, |s| s.button_down = down);
                let done = self.act(token, move |b| b.pointer_button(Button::Left, down)).await;
                if down && done.is_err() {
                    self.let_go();
                }
                done?;
                ok(if down { "Button down." } else { "Button up." })
            }
            "type" => {
                self.guard_typing(&front, true).await?;
                let text = args.str("text")?.to_owned();
                self.review(token, &front, Place::Front, &Act::Text { target: Target::Focused, text: text.clone() }).await?;
                self.act(token, move |b| b.type_text(&text)).await?;
                ok("Typed.")
            }
            "key" => {
                let keys = args.str("text")?.to_owned();
                self.with(token, |s| gate::check_combos(s, &keys))?;
                let repeat = u32::try_from(args.opt_u64("repeat")?.unwrap_or(1).clamp(1, 100)).unwrap_or(1);
                // One at a time, each with every check: `Tab a` may move the focus into a password field, and
                // `Tab Return` moves it before Return lands.
                for c in keys.split_whitespace().map(str::to_owned) {
                    let front = self.guard_input(token).await?;
                    self.guard_typing(&front, c.chars().count() == 1).await?;
                    self.review(token, &front, Place::Front, &Act::Key(c.clone())).await?;
                    self.act(token, move |b| b.key_chord(&c, repeat)).await?;
                }
                ok("Pressed.")
            }
            "hold_key" => {
                let keys = args.str("text")?.to_owned();
                self.with(token, |s| gate::check_combos(s, &keys))?;
                self.guard_typing(&front, keys.chars().count() == 1).await?;
                let secs = Duration::try_from_secs_f64(args.f64("duration")?).map_err(|_| Fail::bad("duration must be a number of seconds"))?.min(HOLD_MAX);
                let millis = u64::try_from(secs.as_millis()).unwrap_or(0);
                self.review(token, &front, Place::Front, &Act::Key(keys.clone())).await?;
                self.act(token, move |b| b.hold_key(&keys, millis)).await?;
                ok("Held.")
            }
            _ => {
                let at = self.point(token, args, "coordinate")?;
                let amount = args.f64("scroll_amount")?.clamp(0.0, SCROLL_MAX);
                let n = i32::try_from(super::scale::whole(amount.round())).unwrap_or(0);
                let (dx, dy) = match args.str("scroll_direction")? {
                    "up" => (0, -n),
                    "down" => (0, n),
                    "left" => (-n, 0),
                    "right" => (n, 0),
                    other => return Err(Fail::bad(format!("scroll_direction must be up, down, left or right, not {other}"))),
                };
                self.act(token, move |b| b.scroll(at, dx, dy)).await?;
                ok("Scrolled.")
            }
        }
    }

    /// The display to look at, a capture of it without the apps the person has not allowed, and its geometry.
    async fn capture(&self, token: &str) -> Result<(RgbaImage, Geometry, DisplayInfo), Fail> {
        let (want, granted) = self.with(token, |s| (s.display, s.apps.iter().map(|a| a.id.clone()).collect::<Vec<_>>()));
        let displays = self.be(|b| b.displays()).await?;
        let d = displays
            .iter()
            .find(|d| d.id == want)
            .or_else(|| displays.iter().find(|d| d.primary))
            .or(displays.first())
            .cloned()
            .ok_or_else(|| Fail::new(ErrorCode::Failed, "no display found"))?;
        let exclude: Vec<String> = self.be(|b| b.list_apps()).await?.into_iter().filter(|a| !granted.contains(&a.id)).map(|a| a.id).collect();
        let id = d.id;
        let cap = self.be(move |b| b.capture_display(id, &exclude)).await?;
        let scale = f(cap.image.width()) / cap.display.size.0.max(1.0);
        let geo = Geometry::of_capture(cap.display.origin, cap.display.size, scale);
        Ok((cap.image, geo, cap.display))
    }

    async fn screenshot(&self, token: &str) -> Step {
        let (img, geo, d) = self.capture(token).await?;
        let content = encode(&resized(img, geo.image))?;
        self.with(token, |s| s.shot = Some(geo));
        Ok(vec![Content::text(format!("Screenshot of {}: {} x {} pixels. Coordinates you send are pixels of this picture.", d.name, geo.image.0, geo.image.1)), content])
    }

    async fn zoom(&self, token: &str, args: &Args) -> Step {
        let (shot, region) = (self.shot(token)?, args.region("region")?);
        let (img, _, _) = self.capture(token).await?;
        let rect = shot.region_to_crop(region, img.dimensions())?;
        let part = cropped(&img, rect);
        let size = fit(part.dimensions());
        Ok(vec![encode(&resized(part, size))?])
    }

    async fn cursor_position(&self, token: &str) -> Step {
        let p = self.be(|b| b.pointer_position()).await?;
        match self.with(token, |s| s.shot).and_then(|g| g.global_to_image(p)) {
            Some(i) => ok(format!("[{}, {}]", i.x.round(), i.y.round())),
            None => ok(format!("The pointer is outside your latest screenshot (at {}, {} in screen points).", p.x.round(), p.y.round())),
        }
    }

    async fn switch_display(&self, token: &str, args: &Args) -> Step {
        let displays = self.be(|b| b.displays()).await?;
        let Some(want) = args.opt_str("display")? else {
            let lines: Vec<String> = displays.iter().map(|d| format!("{}: {} ({} x {} points{})", d.id, d.name, d.size.0, d.size.1, if d.primary { ", main" } else { "" })).collect();
            return ok(lines.join("\n"));
        };
        let d = displays.iter().find(|d| d.id.to_string() == want || d.name.eq_ignore_ascii_case(want)).ok_or_else(|| Fail::bad(format!("no display {want}")))?;
        self.with(token, |s| {
            s.display = d.id;
            s.shot = None;
        });
        ok(format!("Now looking at {}. Take a new screenshot.", d.name))
    }
}
