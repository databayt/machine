use base64::{Engine as _, engine::general_purpose::STANDARD};
use image::{Rgba, RgbaImage};
use serde_json::{Value, json};

use super::{
    encode::encode,
    gate::is_system_combo,
    protocol::{Content, ErrorCode, Fail, Request, Response},
    proxy::to_result,
    scale::{Geometry, Pt, fit},
    tools::{self, Tier},
};

fn pt(x: f64, y: f64) -> Pt {
    Pt { x, y }
}

fn near(a: Pt, b: Pt) {
    assert!((a.x - b.x).abs() < 1e-6 && (a.y - b.y).abs() < 1e-6, "{a:?} != {b:?}");
}

#[test]
fn a_picture_is_sent_within_the_budget() {
    assert_eq!(fit((800, 600)), (800, 600), "a small capture is never enlarged");
    assert_eq!(fit((2880, 1800)), (1356, 848));
    assert_eq!(fit((1920, 1080)), (1430, 804));
    assert_eq!(fit((4000, 500)), (1568, 196), "the long edge rules a thin strip");
    for physical in [(3840, 2160), (5120, 2880), (2560, 1600), (1366, 768), (3000, 3000), (1, 1), (9000, 40)] {
        let (w, h) = fit(physical);
        assert!(w.max(h) <= 1568 && f64::from(w) * f64::from(h) <= 1_150_000.0 * 1.001 && w >= 1 && h >= 1, "{physical:?} -> {w}x{h}");
        let (a, b) = (f64::from(physical.0) / f64::from(physical.1), f64::from(w) / f64::from(h));
        assert!(((a - b) / a).abs() < 0.02 || physical.1 < 100, "aspect {physical:?} -> {w}x{h}");
    }
}

#[test]
fn image_pixels_map_to_global_points_and_back() {
    let main = Geometry::of_capture(pt(0.0, 0.0), (1440.0, 900.0), 2.0);
    assert_eq!(main.image, (1356, 848));
    near(main.image_to_global(pt(678.0, 424.0)).unwrap(), pt(720.0, 450.0));
    near(main.image_to_global(pt(0.0, 0.0)).unwrap(), pt(0.0, 0.0));
    // A second display to the left of the first: negative origin.
    let left = Geometry::of_capture(pt(-1440.0, 0.0), (1440.0, 900.0), 2.0);
    near(left.image_to_global(pt(0.0, 0.0)).unwrap(), pt(-1440.0, 0.0));
    near(left.image_to_global(pt(1356.0, 848.0)).unwrap(), pt(0.0, 900.0));
    for p in [pt(1.0, 1.0), pt(500.5, 300.25), pt(1356.0, 848.0)] {
        near(left.global_to_image(left.image_to_global(p).unwrap()).unwrap(), p);
    }
    assert!(main.global_to_image(pt(-1.0, 5.0)).is_none() && main.global_to_image(pt(1441.0, 5.0)).is_none());
}

#[test]
fn clicks_outside_the_picture_are_refused() {
    let g = Geometry::of_capture(pt(0.0, 0.0), (1440.0, 900.0), 2.0);
    for p in [pt(-1.0, 5.0), pt(5.0, -0.5), pt(1357.0, 5.0), pt(5.0, 849.0), pt(f64::NAN, 1.0)] {
        assert_eq!(g.image_to_global(p).unwrap_err().code, ErrorCode::BadArgs, "{p:?}");
    }
}

#[test]
fn points_and_physical_pixels_use_the_displays_scale() {
    // A Windows desktop at 150%: 1280 x 720 points, 1920 x 1080 pixels, offset to the right of another screen.
    let g = Geometry::of_capture(pt(1280.0, 0.0), (1280.0, 720.0), 1.5);
    assert_eq!(g.image, fit((1920, 1080)));
    near(g.global_to_physical(pt(1280.0 + 640.0, 360.0)), pt(960.0, 540.0));
    near(g.physical_to_global(pt(960.0, 540.0)), pt(1920.0, 360.0));
    near(g.physical_to_global(g.global_to_physical(pt(1500.0, 77.0))), pt(1500.0, 77.0));
}

#[test]
fn a_zoom_region_becomes_a_crop_of_the_full_capture() {
    let shot = Geometry::of_capture(pt(0.0, 0.0), (1440.0, 900.0), 2.0);
    let top_left = shot.region_to_crop([0.0, 0.0, 678.0, 424.0], (2880, 1800)).unwrap();
    assert_eq!(top_left, (0, 0, 1440, 900));
    let (x0, y0, wide, high) = shot.region_to_crop([678.0, 424.0, 1356.0, 848.0], (2880, 1800)).unwrap();
    assert_eq!((x0, y0, x0 + wide, y0 + high), (1440, 900, 2880, 1800));
    for bad in [[10.0, 10.0, 10.0, 50.0], [50.0, 50.0, 10.0, 10.0], [-1.0, 0.0, 10.0, 10.0], [0.0, 0.0, 1357.0, 10.0]] {
        assert_eq!(shot.region_to_crop(bad, (2880, 1800)).unwrap_err().code, ErrorCode::BadArgs, "{bad:?}");
    }
    let (_, _, w, h) = shot.region_to_crop([5.0, 5.0, 5.2, 5.2], (2880, 1800)).unwrap();
    assert!(w >= 1 && h >= 1, "a sliver is still one pixel");
}

#[test]
fn system_combos_are_recognised_by_what_they_are() {
    for c in ["cmd+q", "Command+Q", "⌘+q", "cmd+tab", "cmd+option+esc", "alt+cmd+Escape", "ctrl+cmd+q", "alt+f4", "Alt+F4", "alt+tab", "win+l", "super+d", "meta", "ctrl+alt+del", "ctrl+alt+delete"] {
        assert!(is_system_combo(c), "{c}");
    }
    for c in ["cmd+a", "cmd+shift+4", "ctrl+c", "q", "tab", "alt+f", "f4", "Return", "cmd+w", "ctrl+alt+t", "shift+tab"] {
        assert!(!is_system_combo(c), "{c}");
    }
}

#[test]
fn the_tool_list_is_the_contract() {
    let listed: Vec<String> = tools::all()
        .iter()
        .map(|t| {
            let required: Vec<&str> = t.schema["required"].as_array().unwrap().iter().filter_map(Value::as_str).collect();
            format!("{}({})", t.name, required.join(","))
        })
        .collect();
    let want = "request_access(apps,reason) list_granted_applications() request_full_control() release_full_control() screenshot() zoom(region) \
        left_click(coordinate,action_summary) right_click(coordinate,action_summary) middle_click(coordinate,action_summary) double_click(coordinate,action_summary) \
        triple_click(coordinate,action_summary) left_click_drag(coordinate,action_summary) mouse_move(coordinate,action_summary) left_mouse_down(action_summary) \
        left_mouse_up(action_summary) type(text,action_summary) key(text,action_summary) hold_key(text,duration,action_summary) \
        scroll(coordinate,scroll_direction,scroll_amount,action_summary) cursor_position() wait(duration) switch_display() computer_batch(actions,action_summary) \
        app_list_windows(app) app_screenshot(app) app_ax_find(app) app_click(app,action_summary) app_type(app,text,action_summary) app_key(app,text,action_summary) \
        app_scroll(app,scroll_direction,scroll_amount,action_summary) app_drag(app,start_coordinate,coordinate,action_summary) app_menu(app,path,action_summary) \
        app_zoom(app,region) app_focus(app,action_summary) app_batch(app,actions,action_summary) open_application(app,action_summary) read_clipboard() \
        write_clipboard(text,action_summary)";
    assert_eq!(listed.join(" "), want);
    for t in tools::all() {
        assert_eq!(t.schema["type"], "object", "{}", t.name);
        assert_eq!(t.mutating, t.schema["properties"].get("action_summary").is_some(), "{}", t.name);
        assert!(t.description.len() > 20, "{}", t.name);
        assert_eq!(tools::find(t.name).map(|f| f.tier), Some(t.tier));
    }
    assert!(tools::all().iter().filter(|t| t.tier == Tier::Gate).all(|t| !t.mutating));
}

#[test]
fn the_wire_round_trips_and_keeps_the_token_out_of_logs() {
    let req = Request { token: "secret-token".into(), tool: "left_click".into(), args: json!({ "coordinate": [1, 2] }) };
    let back: Request = serde_json::from_str(&serde_json::to_string(&req).unwrap()).unwrap();
    assert_eq!((back.token.as_str(), back.tool.as_str(), &back.args), ("secret-token", "left_click", &req.args));
    assert!(!format!("{req:?}").contains("secret-token") && format!("{req:?}").contains("left_click"));
    let none: Request = serde_json::from_str(r#"{"token":"t","tool":"screenshot"}"#).unwrap();
    assert!(none.args.is_null());

    let ok = Response::success(vec![Content::text("a"), Content::Image { data: "AAAA".into(), mime: "image/png".into() }]);
    assert_eq!(serde_json::to_value(&ok).unwrap(), json!({ "ok": true, "content": [{ "type": "text", "text": "a" }, { "type": "image", "data": "AAAA", "mime": "image/png" }] }));
    let err = Response::failure(vec![Content::text("partial")], Fail::new(ErrorCode::NotGranted, "m"));
    let line = serde_json::to_string(&err).unwrap();
    assert_eq!(line, r#"{"ok":false,"content":[{"type":"text","text":"partial"}],"error":{"code":"not_granted","message":"m"}}"#);
    assert_eq!(serde_json::from_str::<Response>(&line).unwrap(), err);
}

#[test]
fn every_error_code_has_its_wire_name() {
    use ErrorCode::*;
    let all = [PermissionDenied, NotGranted, FullControlRequired, FrontmostNotGranted, SecureInputActive, PasswordField, SystemComboBlocked, Unsupported, AxWindowUnresolvable, BadArgs, UnknownCaller, Failed];
    let names: Vec<String> = all.iter().map(|c| serde_json::to_value(c).unwrap().as_str().unwrap().to_owned()).collect();
    assert_eq!(
        names,
        ["permission_denied", "not_granted", "full_control_required", "frontmost_not_granted", "secure_input_active", "password_field", "system_combo_blocked", "unsupported", "ax_window_unresolvable", "bad_args", "unknown_caller", "failed"]
    );
}

#[test]
fn a_refusal_reaches_the_agent_as_a_tool_error_after_the_partial_output() {
    let r = to_result(Response::failure(vec![Content::text("step one done")], Fail::new(ErrorCode::FrontmostNotGranted, "Safari is in front")));
    let v = serde_json::to_value(&r).unwrap();
    assert_eq!(v["isError"], true);
    assert_eq!(v["content"][0]["text"], "step one done");
    assert_eq!(v["content"][1]["text"], "frontmost_not_granted: Safari is in front");
    let ok = serde_json::to_value(to_result(Response::success(vec![Content::Image { data: "AAAA".into(), mime: "image/png".into() }]))).unwrap();
    assert_eq!((ok["isError"].clone(), ok["content"][0]["type"].clone(), ok["content"][0]["mimeType"].clone()), (json!(false), json!("image"), json!("image/png")));
}

#[test]
fn a_small_picture_is_a_png_and_a_heavy_one_a_jpeg() {
    let small = RgbaImage::from_pixel(64, 64, Rgba([1, 2, 3, 255]));
    let Content::Image { data, mime } = encode(&small).unwrap() else { panic!() };
    assert_eq!(mime, "image/png");
    assert_eq!(&STANDARD.decode(data).unwrap()[1..4], b"PNG");
    // Noise does not compress: the PNG is over 1.5 MB, so it goes out as a JPEG.
    let mut x = 12345_u32;
    let noise = RgbaImage::from_fn(1000, 700, |_, _| {
        x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let b = x.to_be_bytes();
        Rgba([b[0], b[1], b[2], 255])
    });
    let Content::Image { data, mime } = encode(&noise).unwrap() else { panic!() };
    assert_eq!(mime, "image/jpeg");
    assert_eq!(&STANDARD.decode(data).unwrap()[..2], &[0xFF, 0xD8]);
}
