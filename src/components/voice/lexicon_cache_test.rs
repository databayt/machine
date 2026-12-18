use super::*;
use std::sync::Mutex;

struct Mock(Mutex<Option<Result<String, ApiError>>>);

impl Api for Mock {
    fn get(&self, _path: &str) -> impl std::future::Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(self.0.lock().map_or(Err(ApiError::NoToken), |mut a| a.take().unwrap_or(Err(ApiError::NoToken))))
    }
    fn post(&self, _path: &str, _body: String) -> impl std::future::Future<Output = Result<String, ApiError>> + Send {
        std::future::ready(Err(ApiError::NoToken))
    }
}

fn run(api: &Mock, dir: &Path, now: u64) -> bool {
    tokio::runtime::Builder::new_current_thread().build().is_ok_and(|rt| rt.block_on(fetch_into(api, dir, now)))
}

const ANSWER: &str = r#"{"words":[{"w":"Tarvelin","kind":"person","also":["Tarv"]},{"w":"Brightwater Academy","kind":"client"},{"w":"","kind":"x"}],"at":"2026-12-18T10:00:00Z"}"#;

#[test]
fn missing_and_damaged_files_are_no_names_and_stale() {
    let dir = tempfile::tempdir().unwrap();
    assert!(read(dir.path()).is_none() && is_stale(dir.path(), 1_000_000));
    std::fs::write(dir.path().join(FILE), "{ not json").unwrap();
    assert!(read(dir.path()).is_none() && is_stale(dir.path(), 1_000_000));
}

#[test]
fn an_answer_is_stored_and_fresh_for_six_hours() {
    let dir = tempfile::tempdir().unwrap();
    assert!(run(&Mock(Mutex::new(Some(Ok(ANSWER.to_owned())))), dir.path(), 1_000_000));
    let file = read(dir.path()).unwrap();
    let names = names_of(&file);
    assert_eq!(names.len(), 2, "the empty word is dropped");
    assert_eq!((names[0].w.as_str(), names[0].kind, names[0].also.len()), ("Tarvelin", Kind::Person, 1));
    assert!(!is_stale(dir.path(), 1_000_000 + STALE_SECS - 1));
    assert!(is_stale(dir.path(), 1_000_000 + STALE_SECS));
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(std::fs::metadata(dir.path().join(FILE)).unwrap().permissions().mode() & 0o777, 0o600);
    }
}

#[test]
fn a_404_or_no_network_leaves_the_old_file() {
    let dir = tempfile::tempdir().unwrap();
    assert!(run(&Mock(Mutex::new(Some(Ok(ANSWER.to_owned())))), dir.path(), 5));
    let before = std::fs::read_to_string(dir.path().join(FILE)).unwrap();
    for err in [ApiError::Status { status: 404, body: "x".into() }, ApiError::Transport("down".into()), ApiError::NoToken] {
        assert!(!run(&Mock(Mutex::new(Some(Err(err)))), dir.path(), 9_999_999));
    }
    assert!(!run(&Mock(Mutex::new(Some(Ok("garbage".into())))), dir.path(), 9_999_999));
    assert_eq!(std::fs::read_to_string(dir.path().join(FILE)).unwrap(), before);
}

#[test]
fn a_long_or_odd_word_is_cleaned_or_dropped() {
    let file = WordsFile { words: vec![RawWord { w: "a\u{0}b  c".into(), kind: "repo".into(), also: vec![String::new(), "x".repeat(200)] }, RawWord { w: "y".repeat(61), ..RawWord::default() }], ..WordsFile::default() };
    let names = names_of(&file);
    assert_eq!(names.len(), 1);
    assert_eq!((names[0].w.as_str(), names[0].also.len()), ("ab c", 0));
}

#[test]
fn no_runtime_means_no_refresh() {
    let dir = tempfile::tempdir().unwrap();
    refresh_if_stale(dir.path(), 77);
    assert!(read(dir.path()).is_none());
}
