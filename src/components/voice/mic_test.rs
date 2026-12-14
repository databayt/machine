use super::*;

fn u(s: &str) -> tauri::Url {
    s.parse().expect("a test url")
}

#[test]
fn the_apps_own_pages_are_known() {
    for page in ["http://tauri.localhost/en/", "https://tauri.localhost/", "tauri://localhost/", "tauri://localhost/ar/voice"] {
        assert!(own_page(Some(&u(page)), false), "{page}");
    }
}

#[test]
fn the_dev_server_is_the_apps_page_only_in_a_dev_build() {
    for page in ["http://localhost:3000/en/", "http://127.0.0.1:3000/"] {
        assert!(own_page(Some(&u(page)), true), "{page}");
        assert!(!own_page(Some(&u(page)), false), "{page}");
    }
}

#[test]
fn another_site_or_no_page_is_never_the_apps_page() {
    for page in ["https://chatgpt.com/", "https://tauri.localhost.evil.com/", "https://kun.databayt.org/en", "file:///tmp/x.html", "ftp://tauri.localhost/"] {
        assert!(!own_page(Some(&u(page)), true), "{page}");
    }
    assert!(!own_page(None, true));
}

#[test]
fn only_the_main_window_asking_for_the_microphone_on_its_own_page_is_granted() {
    let own = u("http://tauri.localhost/en/");
    assert!(grants("main", true, Some(&own), false));
    assert!(grants("main", true, Some(&u("http://localhost:3000/en/")), true));
    assert!(!grants("main", true, Some(&u("http://localhost:3000/en/")), false));
    assert!(!grants("main", true, Some(&u("https://chatgpt.com/")), true));
    assert!(!grants("brainstorm-1", true, Some(&own), true), "a child window is never granted");
    assert!(!grants("main", false, Some(&own), true), "only the microphone");
    assert!(!grants("main", true, None, true), "no page is no grant");
}
