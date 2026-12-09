use std::sync::{
    Arc,
    atomic::{AtomicU32, AtomicUsize},
};

use super::*;

type Cache = Swr<String, u32>;

fn leak(dir: &std::path::Path, fresh_for: Duration) -> &'static Cache {
    Box::leak(Box::new(Swr::new("probe", fresh_for).in_dir(dir.to_path_buf())))
}

fn key() -> String {
    "k".to_owned()
}

async fn wait_for(cond: impl Fn() -> bool) {
    for _ in 0..200 {
        if cond() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("condition not reached");
}

fn on_disk(dir: &std::path::Path) -> Option<serde_json::Value> {
    let text = std::fs::read_to_string(dir.join("probe.json")).ok()?;
    serde_json::from_str::<serde_json::Value>(&text).ok()?.get("value").cloned()
}

#[tokio::test]
async fn no_snapshot_computes_inline_and_writes_the_file() {
    let tmp = tempfile::tempdir().unwrap();
    let c = leak(tmp.path(), Duration::from_mins(1));
    let (v, src) = c.get(&key(), false, |_| async { Ok::<_, ()>(7) }, |_| {}).await.unwrap();
    assert_eq!((v, src), (7, Source::Computed));
    assert_eq!(on_disk(tmp.path()), Some(serde_json::json!(7)));
    let (v, src) = c.get(&key(), false, |_| async { Ok::<_, ()>(8) }, |_| {}).await.unwrap();
    assert_eq!((v, src), (7, Source::Fresh));
}

#[tokio::test]
async fn serves_the_snapshot_then_stores_the_recompute_and_says_so() {
    let tmp = tempfile::tempdir().unwrap();
    // The last run left 1 on disk.
    let last_run = leak(tmp.path(), Duration::ZERO);
    assert!(last_run.store_at(last_run.generation(), &key(), &1));
    // A cold launch: a new cache over the same folder, nothing in memory.
    let c = leak(tmp.path(), Duration::ZERO);
    let fired = Arc::new(AtomicU32::new(0));
    let f = fired.clone();
    let (v, src) = c
        .get(&key(), false, |m| async move { assert_eq!(m, Mode::Background); Ok::<_, ()>(2) }, move |v| f.store(*v, Ordering::SeqCst))
        .await
        .unwrap();
    assert_eq!((v, src), (1, Source::Stale));
    wait_for(|| fired.load(Ordering::SeqCst) == 2).await;
    assert_eq!(on_disk(tmp.path()), Some(serde_json::json!(2)));
    let (v, _) = c.get(&key(), false, |_| async { Ok::<_, ()>(3) }, |_| {}).await.unwrap();
    assert_eq!(v, 2);
}

#[tokio::test]
async fn an_unchanged_recompute_does_not_fire() {
    let tmp = tempfile::tempdir().unwrap();
    let c = leak(tmp.path(), Duration::ZERO);
    c.store_at(c.generation(), &key(), &5);
    let ran = Arc::new(AtomicUsize::new(0));
    let r = ran.clone();
    let fired = Arc::new(AtomicUsize::new(0));
    let f = fired.clone();
    c.get(&key(), false, move |_| { r.fetch_add(1, Ordering::SeqCst); async { Ok::<_, ()>(5) } }, move |_| { f.fetch_add(1, Ordering::SeqCst); })
        .await
        .unwrap();
    wait_for(|| ran.load(Ordering::SeqCst) == 1 && !c.busy.load(Ordering::SeqCst)).await;
    assert_eq!(fired.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn one_recompute_at_a_time() {
    let tmp = tempfile::tempdir().unwrap();
    let c = leak(tmp.path(), Duration::ZERO);
    c.store_at(c.generation(), &key(), &1);
    let ran = Arc::new(AtomicUsize::new(0));
    for _ in 0..3 {
        let r = ran.clone();
        c.get(&key(), false, move |_| { r.fetch_add(1, Ordering::SeqCst); async { tokio::time::sleep(Duration::from_millis(100)).await; Ok::<_, ()>(2) } }, |_| {})
            .await
            .unwrap();
    }
    wait_for(|| !c.busy.load(Ordering::SeqCst)).await;
    assert_eq!(ran.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn invalidate_deletes_the_file_and_drops_a_recompute_in_flight() {
    let tmp = tempfile::tempdir().unwrap();
    let c = leak(tmp.path(), Duration::ZERO);
    c.store_at(c.generation(), &key(), &1);
    assert!(on_disk(tmp.path()).is_some());
    c.get(&key(), false, |_| async { tokio::time::sleep(Duration::from_millis(100)).await; Ok::<_, ()>(2) }, |_| {})
        .await
        .unwrap();
    c.invalidate();
    assert!(on_disk(tmp.path()).is_none());
    wait_for(|| !c.busy.load(Ordering::SeqCst)).await;
    assert!(on_disk(tmp.path()).is_none(), "the overtaken recompute must not write the file back");
    let (v, src) = c.get(&key(), false, |_| async { Ok::<_, ()>(9) }, |_| {}).await.unwrap();
    assert_eq!((v, src), (9, Source::Computed));
}

#[tokio::test]
async fn another_key_or_an_old_snapshot_is_not_served() {
    let tmp = tempfile::tempdir().unwrap();
    let c = leak(tmp.path(), Duration::ZERO);
    c.store_at(c.generation(), &key(), &1);
    let other = leak(tmp.path(), Duration::ZERO);
    let (v, src) = other.get(&"other".to_owned(), false, |_| async { Ok::<_, ()>(4) }, |_| {}).await.unwrap();
    assert_eq!((v, src), (4, Source::Computed));
    // 100 seconds old against a 10 second limit.
    let doc = serde_json::json!({ "key": "k", "at": 1, "value": 1 });
    std::fs::write(tmp.path().join("probe.json"), doc.to_string()).unwrap();
    let old: &'static Cache = Box::leak(Box::new(Swr::new("probe", Duration::ZERO).max_age(Duration::from_secs(10)).in_dir(tmp.path().to_path_buf())));
    let (v, src) = old.get(&key(), false, |_| async { Ok::<_, ()>(6) }, |_| {}).await.unwrap();
    assert_eq!((v, src), (6, Source::Computed));
}

#[tokio::test]
async fn an_error_is_not_stored() {
    let tmp = tempfile::tempdir().unwrap();
    let c = leak(tmp.path(), Duration::from_mins(1));
    assert!(c.get(&key(), false, |_| async { Err::<u32, _>("down") }, |_| {}).await.is_err());
    assert!(on_disk(tmp.path()).is_none());
}
