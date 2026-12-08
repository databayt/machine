use std::io::Write as _;

use tar::EntryType;

use super::*;

/// One entry of a test archive: a raw name (so `..` and `/` can be tried), a kind, a link target and a body.
struct E {
    name: &'static str,
    kind: EntryType,
    link: Option<&'static str>,
    body: &'static [u8],
    mode: u32,
}

fn file(name: &'static str, body: &'static [u8]) -> E {
    E { name, kind: EntryType::Regular, link: None, body, mode: 0o644 }
}
fn link(name: &'static str, to: &'static str) -> E {
    E { name, kind: EntryType::Symlink, link: Some(to), body: b"", mode: 0o777 }
}

fn tar_gz(path: &Path, entries: &[E]) {
    let gz = flate2::write::GzEncoder::new(File::create(path).unwrap(), flate2::Compression::fast());
    let mut b = tar::Builder::new(gz);
    for e in entries {
        let mut h = tar::Header::new_gnu();
        {
            let g = h.as_gnu_mut().unwrap();
            g.name[..e.name.len()].copy_from_slice(e.name.as_bytes());
            if let Some(l) = e.link {
                g.linkname[..l.len()].copy_from_slice(l.as_bytes());
            }
        }
        h.set_size(e.body.len() as u64);
        h.set_mode(e.mode);
        h.set_entry_type(e.kind);
        h.set_cksum();
        b.append(&h, e.body).unwrap();
    }
    b.into_inner().unwrap().finish().unwrap();
}

fn zip_file(path: &Path, entries: &[(&str, &[u8], Option<u32>)]) {
    let mut z = zip::ZipWriter::new(File::create(path).unwrap());
    for (name, body, mode) in entries {
        let mut o = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
        if let Some(m) = mode {
            o = o.unix_permissions(*m);
        }
        z.start_file(*name, o).unwrap();
        z.write_all(body).unwrap();
    }
    z.finish().unwrap();
}

struct Setup {
    tmp: tempfile::TempDir,
    archive: PathBuf,
    dest: PathBuf,
}

fn setup(name: &str) -> Setup {
    let t = tempfile::tempdir().unwrap();
    let dest = t.path().join("out");
    fs::create_dir(&dest).unwrap();
    Setup { archive: t.path().join(name), dest, tmp: t }
}

/// Nothing may be written outside `dest`, whatever is refused.
fn outside_is_empty(s: &Setup) {
    let siblings: Vec<_> = fs::read_dir(s.tmp.path()).unwrap().map(|e| e.unwrap().file_name()).collect();
    assert_eq!(siblings.len(), 2, "only the archive and the folder: {siblings:?}");
}

/// The macOS and Linux builds ship `libggml.dylib -> libggml.1.dylib` style links; a Windows computer unpacks a zip with
/// none, so the links (and the executable bit) are asserted where a link can be made.
#[test]
fn a_runner_archive_unpacks_with_its_links_and_its_executable_bit() {
    let s = setup("r.tar.gz");
    let mut entries = vec![
        E { name: "llama-b13056/", kind: EntryType::Directory, link: None, body: b"", mode: 0o755 },
        E { name: "llama-b13056/llama-server", kind: EntryType::Regular, link: None, body: b"bin", mode: 0o755 },
        file("llama-b13056/libggml.1.2.0.dylib", b"lib"),
    ];
    if cfg!(unix) {
        entries.push(link("llama-b13056/libggml.1.dylib", "libggml.1.2.0.dylib"));
        entries.push(link("llama-b13056/libggml.dylib", "libggml.1.dylib"));
    }
    tar_gz(&s.archive, &entries);
    unpack(&s.archive, Pack::TarGz, &s.dest).unwrap();
    let bin = find_binary(&s.dest, "llama-server").unwrap();
    assert_eq!(bin, s.dest.join("llama-b13056/llama-server"));
    assert_eq!(fs::read(&bin).unwrap(), b"bin");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(fs::read(s.dest.join("llama-b13056/libggml.dylib")).unwrap(), b"lib", "the link resolves inside the folder");
        assert_eq!(fs::metadata(&bin).unwrap().permissions().mode() & 0o777, 0o755);
        assert!(fs::symlink_metadata(s.dest.join("llama-b13056/libggml.1.dylib")).unwrap().file_type().is_symlink());
    }
}

/// Where a link cannot be made, one in an archive is refused outright (and nothing is written for it).
#[cfg(not(unix))]
#[test]
fn a_link_is_refused_where_links_cannot_be_made() {
    let s = setup("l.tar.gz");
    tar_gz(&s.archive, &[file("a/real", b"1"), link("a/ln", "real")]);
    assert!(matches!(unpack(&s.archive, Pack::TarGz, &s.dest), Err(UnpackError::Kind(_))));
    assert!(fs::symlink_metadata(s.dest.join("a/ln")).is_err(), "no link was made");
}

#[test]
fn names_that_leave_the_folder_are_refused_and_nothing_is_written() {
    for bad in ["../evil", "a/../../evil", "/etc/evil", "C:evil", "a\\b", "..", "a/./../../x"] {
        let s = setup("e.tar.gz");
        tar_gz(&s.archive, &[file("ok/first", b"x"), file(Box::leak(bad.to_owned().into_boxed_str()), b"pwned")]);
        let err = unpack(&s.archive, Pack::TarGz, &s.dest).unwrap_err();
        assert!(matches!(err, UnpackError::Escape(_)), "{bad}: {err}");
        outside_is_empty(&s);
    }
}

#[test]
fn a_link_that_points_outside_is_refused() {
    for target in ["/etc/passwd", "../../outside", "../../../x", "sub/../../../x", "", "C:/x"] {
        let s = setup("l.tar.gz");
        tar_gz(&s.archive, &[link("d/ln", Box::leak(target.to_owned().into_boxed_str()))]);
        let err = unpack(&s.archive, Pack::TarGz, &s.dest).unwrap_err();
        assert!(matches!(err, UnpackError::Escape(_)), "{target:?}: {err}");
        assert!(fs::symlink_metadata(s.dest.join("d/ln")).is_err(), "no link was made for {target:?}");
        outside_is_empty(&s);
    }
}

#[cfg(unix)]
#[test]
fn a_link_inside_the_folder_is_fine_even_with_dots() {
    let s = setup("l.tar.gz");
    tar_gz(&s.archive, &[file("a/real", b"1"), link("a/b/ln", "../real")]);
    unpack(&s.archive, Pack::TarGz, &s.dest).unwrap();
    assert_eq!(fs::read(s.dest.join("a/b/ln")).unwrap(), b"1");
}

#[test]
fn nothing_is_written_through_a_link_the_archive_made() {
    // `d` is a link to `.`; a file under `d/` would land beside it, and `d/..` tricks are the classic way out.
    let s = setup("t.tar.gz");
    tar_gz(&s.archive, &[link("d", "."), file("d/x", b"through")]);
    assert!(unpack(&s.archive, Pack::TarGz, &s.dest).is_err());
}

/// Needs a link that can really be made, so only where symlinks exist.
#[cfg(unix)]
#[test]
fn a_link_already_made_is_never_followed() {
    let s = setup("t2.tar.gz");
    tar_gz(&s.archive, &[link("d", "target"), file("target", b"1"), file("d", b"overwrite")]);
    assert!(unpack(&s.archive, Pack::TarGz, &s.dest).is_err(), "a name already taken by a link is not opened");
    assert_eq!(fs::read(s.dest.join("target")).unwrap(), b"1");
    let s = setup("t3.tar.gz");
    tar_gz(&s.archive, &[link("up", "."), link("ln", "up/x")]);
    assert!(matches!(unpack(&s.archive, Pack::TarGz, &s.dest), Err(UnpackError::Escape(_))), "a link whose target runs through a link");
}

#[test]
fn devices_pipes_and_dangling_hard_links_are_refused() {
    for kind in [EntryType::Char, EntryType::Block, EntryType::Fifo] {
        let s = setup("k.tar.gz");
        tar_gz(&s.archive, &[E { name: "dev", kind, link: None, body: b"", mode: 0o666 }]);
        assert!(matches!(unpack(&s.archive, Pack::TarGz, &s.dest), Err(UnpackError::Kind(_))), "{kind:?}");
    }
    let s = setup("h.tar.gz");
    tar_gz(&s.archive, &[E { name: "h", kind: EntryType::Link, link: Some("../../etc/passwd"), body: b"", mode: 0o644 }]);
    assert!(matches!(unpack(&s.archive, Pack::TarGz, &s.dest), Err(UnpackError::Escape(_))));
    let s = setup("h2.tar.gz");
    tar_gz(&s.archive, &[file("a", b"same"), E { name: "b", kind: EntryType::Link, link: Some("a"), body: b"", mode: 0o644 }]);
    unpack(&s.archive, Pack::TarGz, &s.dest).unwrap();
    assert_eq!(fs::read(s.dest.join("b")).unwrap(), b"same");
}

#[test]
fn a_folder_that_is_not_empty_is_not_unpacked_into() {
    let s = setup("r.tar.gz");
    tar_gz(&s.archive, &[file("a", b"x")]);
    fs::write(s.dest.join("mine"), "keep").unwrap();
    assert_eq!(unpack(&s.archive, Pack::TarGz, &s.dest).unwrap_err(), UnpackError::NotEmpty);
    assert_eq!(fs::read_to_string(s.dest.join("mine")).unwrap(), "keep");
}

#[test]
fn a_bomb_is_stopped_by_the_entry_count() {
    let s = setup("many.tar.gz");
    let gz = flate2::write::GzEncoder::new(File::create(&s.archive).unwrap(), flate2::Compression::fast());
    let mut b = tar::Builder::new(gz);
    for i in 0..=MAX_ENTRIES {
        let mut h = tar::Header::new_gnu();
        h.set_path(format!("f{i}")).unwrap();
        h.set_size(0);
        h.set_mode(0o644);
        h.set_cksum();
        b.append(&h, &b""[..]).unwrap();
    }
    b.into_inner().unwrap().finish().unwrap();
    assert_eq!(unpack(&s.archive, Pack::TarGz, &s.dest).unwrap_err(), UnpackError::TooBig);
}

#[test]
fn a_garbage_archive_is_a_format_error() {
    let s = setup("junk.tar.gz");
    fs::write(&s.archive, b"this is not an archive at all").unwrap();
    assert!(matches!(unpack(&s.archive, Pack::TarGz, &s.dest), Err(UnpackError::Format(_) | UnpackError::Io(_))));
    let s = setup("junk.zip");
    fs::write(&s.archive, b"PK nope").unwrap();
    assert!(matches!(unpack(&s.archive, Pack::Zip, &s.dest), Err(UnpackError::Format(_))));
}

#[test]
fn a_zip_unpacks_and_a_flat_layout_is_found() {
    let s = setup("w.zip");
    zip_file(&s.archive, &[("llama-server.exe", b"exe", None), ("ggml.dll", b"dll", None), ("sub/readme.txt", b"hi", None)]);
    unpack(&s.archive, Pack::Zip, &s.dest).unwrap();
    assert_eq!(find_binary(&s.dest, "llama-server.exe"), Some(s.dest.join("llama-server.exe")));
    assert_eq!(fs::read(s.dest.join("sub/readme.txt")).unwrap(), b"hi");
    assert_eq!(find_binary(&s.dest, "llama-server"), None);
}

#[test]
fn a_zip_entry_that_leaves_the_folder_is_refused() {
    for bad in ["../evil.dll", "/abs/evil.dll", "a/../../evil", "C:/evil", "a\\..\\..\\evil"] {
        let s = setup("e.zip");
        zip_file(&s.archive, &[("ok.txt", b"1", None), (bad, b"pwned", None)]);
        let err = unpack(&s.archive, Pack::Zip, &s.dest).unwrap_err();
        assert!(matches!(err, UnpackError::Escape(_)), "{bad}: {err}");
        outside_is_empty(&s);
    }
}

#[test]
fn a_zip_link_or_device_is_refused() {
    let s = setup("l.zip");
    let mut z = zip::ZipWriter::new(File::create(&s.archive).unwrap());
    z.add_symlink("ln", "/etc/passwd", zip::write::SimpleFileOptions::default()).unwrap();
    z.finish().unwrap();
    assert!(matches!(unpack(&s.archive, Pack::Zip, &s.dest), Err(UnpackError::Kind(_))));
    assert!(fs::symlink_metadata(s.dest.join("ln")).is_err(), "no link was made");
}

#[test]
fn name_and_link_rules_in_isolation() {
    assert_eq!(safe_rel("a/b").unwrap(), Some(PathBuf::from("a/b")));
    assert_eq!(safe_rel("./a//b/").unwrap(), Some(PathBuf::from("a/b")));
    assert_eq!(safe_rel("./").unwrap(), None);
    assert!(safe_rel("a/../b").is_err(), "even a `..` that stays inside is not needed by any archive here");
    assert_eq!(link_target(Path::new("d/ln"), "x").unwrap(), PathBuf::from("d/x"));
    assert_eq!(link_target(Path::new("d/e/ln"), "../x").unwrap(), PathBuf::from("d/x"));
    assert!(link_target(Path::new("ln"), "..").is_err());
    assert!(link_target(Path::new("ln"), ".").is_err(), "a link to the folder itself");
}
