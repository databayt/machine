use super::*;

#[test]
fn every_computer_gets_its_own_build() {
    let want = [
        ("macos", "aarch64", "llama-b13056-bin-macos-arm64.tar.gz"),
        ("macos", "x86_64", "llama-b13056-bin-macos-x64.tar.gz"),
        ("windows", "x86_64", "llama-b13056-bin-win-cpu-x64.zip"),
        ("windows", "aarch64", "llama-b13056-bin-win-cpu-arm64.zip"),
        ("linux", "x86_64", "llama-b13056-bin-ubuntu-x64.tar.gz"),
        ("linux", "aarch64", "llama-b13056-bin-ubuntu-arm64.tar.gz"),
    ];
    for (os, arch, name) in want {
        assert_eq!(asset_for(os, arch).map(|a| a.name), Some(name), "{os} {arch}");
    }
    assert_eq!(asset_for("freebsd", "x86_64"), None);
    assert_eq!(asset_for("linux", "riscv64"), None);
}

#[test]
fn the_pinned_numbers_are_the_checked_ones() {
    assert_eq!(ASSETS.iter().map(|a| a.size).sum::<u64>(), 17_197_683 + 12_806_597 + 25_635_717 + 13_564_631 + 23_823_878 + 19_359_829);
    for a in &ASSETS {
        assert_eq!(a.sha256.len(), 64, "{}", a.name);
        assert!(a.sha256.bytes().all(|b| b.is_ascii_hexdigit()));
        assert!(a.name.contains(RUNNER_TAG));
        assert!(pack_of(a.name).is_some(), "{} has a known packing", a.name);
    }
    assert_eq!(MODEL_SIZE, 1_561_318_368);
    assert_eq!(MODEL_SHA256, "ec2d5801640099e97d8d7e8003ad4d81f336e757811f03a26173dddf386602fd");
    assert!(MODEL_URL.contains("8ad02b786ab81e33d465e1c80562640c55ab2877"), "the revision is pinned, not `main`");
    assert!(MODEL_URL.ends_with(MODEL_FILE));
    assert_eq!(runner_url(&ASSETS[0]), "https://github.com/ggml-org/llama.cpp/releases/download/b13056/llama-b13056-bin-macos-arm64.tar.gz");
}

#[test]
fn archives_are_told_apart_by_name() {
    assert_eq!(pack_of("x.tar.gz"), Some(Pack::TarGz));
    assert_eq!(pack_of("x.ZIP"), Some(Pack::Zip));
    assert_eq!(pack_of("x.tar.xz"), None);
    assert_eq!(server_name(true), "llama-server.exe");
    assert_eq!(server_name(false), "llama-server");
}

#[test]
fn paths_keep_downloads_apart_from_the_shared_models_folder() {
    let d = Dirs::new(Path::new("/h/.kun/machine"), PathBuf::from("/h/.kun/machine/models"));
    assert_eq!(d.root, PathBuf::from("/h/.kun/machine/llama"));
    assert_eq!(d.model(), PathBuf::from("/h/.kun/machine/models/MiniCPM5-2B-Q4_K_M.gguf"));
    assert_eq!(d.model_part(), PathBuf::from("/h/.kun/machine/models/MiniCPM5-2B-Q4_K_M.gguf.part"));
    assert_eq!(d.runner(), PathBuf::from("/h/.kun/machine/llama/b13056"));
    let a = &ASSETS[2];
    assert_eq!(d.archive_part(a), PathBuf::from("/h/.kun/machine/llama/llama-b13056-bin-win-cpu-x64.zip.part"));
}
