use super::preview_url;

#[test]
fn gives_back_a_small_picture_and_nothing_for_other_files() {
    let t = tempfile::tempdir().unwrap();
    let png = t.path().join("wide.png");
    image::RgbImage::new(800, 400).save(&png).unwrap();
    assert!(preview_url(&png, 100).unwrap().starts_with("data:image/jpeg;base64,"));

    let see_through = t.path().join("alpha.png");
    image::RgbaImage::new(10, 10).save(&see_through).unwrap();
    assert!(preview_url(&see_through, 100).unwrap().starts_with("data:image/png;base64,"));

    // The name is not trusted: the bytes decide.
    let secret = t.path().join("secret.png");
    std::fs::write(&secret, b"PASSWORD=1").unwrap();
    assert!(preview_url(&secret, 100).is_none());
    assert!(preview_url(t.path(), 100).is_none());
    assert!(preview_url(&t.path().join("missing.png"), 100).is_none());
}
