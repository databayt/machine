//! `ondevice::catalog` — what is downloaded and where it goes. Pure: constants, file names, paths.
//!
//! Two things come down: the runner (`llama-server` from a pinned llama.cpp release, a few tens of MB) and the model
//! (`MiniCPM5-2B-Q4_K_M.gguf`, 1.56 GB, Apache 2.0, a pinned revision). Both are size- and sha256-checked.

use std::path::{Path, PathBuf};

/// The llama.cpp release the numbers were measured on (their `b13056`).
pub const RUNNER_TAG: &str = "b13056";

/// One archive of the pinned release.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Asset {
    pub name: &'static str,
    pub size: u64,
    pub sha256: &'static str,
}

/// The six builds the app can use (CPU or Metal; no CUDA, so the same file runs everywhere).
pub const ASSETS: [Asset; 6] = [
    Asset { name: "llama-b13056-bin-macos-arm64.tar.gz", size: 17_197_683, sha256: "e85d607fc55a8bc051df0238c930c7432756f93bf31623ad06a346dea1fc86b1" },
    Asset { name: "llama-b13056-bin-macos-x64.tar.gz", size: 12_806_597, sha256: "8a2e85ad4723a6a18df25967ec350ed8bfcede56b3b39426d41496af8b56a366" },
    Asset { name: "llama-b13056-bin-win-cpu-x64.zip", size: 25_635_717, sha256: "9cbd45d376128061f586b3c84b964ea85161a956607d4d6297f94b2780451a09" },
    Asset { name: "llama-b13056-bin-win-cpu-arm64.zip", size: 13_564_631, sha256: "2f902135a4fedd2ab7b5128bccd26d49605feedebba17f1f385ce8b3fae44913" },
    Asset { name: "llama-b13056-bin-ubuntu-x64.tar.gz", size: 23_823_878, sha256: "1d5cf3f6da84c015446bfe0cb0b62a40492444c91c56709d72f19f5549938ea4" },
    Asset { name: "llama-b13056-bin-ubuntu-arm64.tar.gz", size: 19_359_829, sha256: "f16d43ac3a84c05b0191755f87da4209d04b4030298311dffe46193f7993dde5" },
];

/// The asset for an OS and CPU, named as `std::env::consts::{OS, ARCH}` names them. `None`: no build for this computer.
#[must_use]
pub fn asset_for(os: &str, arch: &str) -> Option<&'static Asset> {
    let name = match (os, arch) {
        ("macos", "aarch64") => "llama-b13056-bin-macos-arm64.tar.gz",
        ("macos", "x86_64") => "llama-b13056-bin-macos-x64.tar.gz",
        ("windows", "x86_64") => "llama-b13056-bin-win-cpu-x64.zip",
        ("windows", "aarch64") => "llama-b13056-bin-win-cpu-arm64.zip",
        ("linux", "x86_64") => "llama-b13056-bin-ubuntu-x64.tar.gz",
        ("linux", "aarch64") => "llama-b13056-bin-ubuntu-arm64.tar.gz",
        _ => return None,
    };
    ASSETS.iter().find(|a| a.name == name)
}

/// This computer's asset.
#[must_use]
pub fn asset_here() -> Option<&'static Asset> {
    asset_for(std::env::consts::OS, std::env::consts::ARCH)
}

#[must_use]
pub fn runner_url(asset: &Asset) -> String {
    format!("https://github.com/ggml-org/llama.cpp/releases/download/{RUNNER_TAG}/{}", asset.name)
}

/// How the archive is packed: by its name.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pack {
    TarGz,
    Zip,
}

#[must_use]
pub fn pack_of(name: &str) -> Option<Pack> {
    if name.ends_with(".tar.gz") {
        Some(Pack::TarGz)
    } else if Path::new(name).extension().is_some_and(|e| e.eq_ignore_ascii_case("zip")) {
        Some(Pack::Zip)
    } else {
        None
    }
}

/// The runner's executable, by OS.
#[must_use]
pub const fn server_name(os_windows: bool) -> &'static str {
    if os_windows { "llama-server.exe" } else { "llama-server" }
}

pub const MODEL_FILE: &str = "MiniCPM5-2B-Q4_K_M.gguf";
pub const MODEL_SIZE: u64 = 1_561_318_368;
pub const MODEL_SHA256: &str = "ec2d5801640099e97d8d7e8003ad4d81f336e757811f03a26173dddf386602fd";
pub const MODEL_URL: &str = "https://huggingface.co/openbmb/MiniCPM5-2B-GGUF/resolve/8ad02b786ab81e33d465e1c80562640c55ab2877/MiniCPM5-2B-Q4_K_M.gguf";

/// Where things live. `root` is this feature's own folder (`~/.kun/machine/llama`): everything in it was put there by this
/// feature. `models` is the shared models folder (the speech models live there too, and so may a copy of this model the
/// person already had): a file there is adopted, never changed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Dirs {
    pub root: PathBuf,
    pub models: PathBuf,
}

impl Dirs {
    #[must_use]
    pub fn new(machine_dir: &Path, models: PathBuf) -> Self {
        Self { root: machine_dir.join("llama"), models }
    }
    #[must_use]
    pub fn model(&self) -> PathBuf {
        self.models.join(MODEL_FILE)
    }
    #[must_use]
    pub fn model_part(&self) -> PathBuf {
        self.models.join(format!("{MODEL_FILE}.part"))
    }
    #[must_use]
    pub fn archive(&self, asset: &Asset) -> PathBuf {
        self.root.join(asset.name)
    }
    #[must_use]
    pub fn archive_part(&self, asset: &Asset) -> PathBuf {
        self.root.join(format!("{}.part", asset.name))
    }
    /// The unpacked runner: a new folder, named for the release.
    #[must_use]
    pub fn runner(&self) -> PathBuf {
        self.root.join(RUNNER_TAG)
    }
    #[must_use]
    pub fn manifest(&self) -> PathBuf {
        self.root.join("manifest.json")
    }
    #[must_use]
    pub fn fit(&self) -> PathBuf {
        self.root.join("fit.json")
    }
    #[must_use]
    pub fn log(&self) -> PathBuf {
        self.root.join("server.log")
    }
}

#[cfg(test)]
#[path = "catalog_test.rs"]
mod tests;
