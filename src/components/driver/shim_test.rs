use std::{ffi::OsString, fs, path::PathBuf};

use super::*;

/// What `npm i -g @openai/codex` writes as `codex.cmd` (cmd-shim 7).
const NPM: &str = "@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\nIF EXIST \"%dp0%\\node.exe\" (\r\n  SET \"_prog=%dp0%\\node.exe\"\r\n) ELSE (\r\n  SET \"_prog=node\"\r\n  SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & \"%_prog%\"  \"%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js\" %*\r\n";

/// The same with a node flag baked in (`bin` entries can carry one).
const NPM_FLAG: &str = "@ECHO off\r\nSETLOCAL\r\nCALL :find_dp0\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & \"%_prog%\" --no-warnings \"%dp0%\\node_modules\\opencode-ai\\bin\\opencode.mjs\" %*\r\n";

/// A package that ships a program: no node in the launch line.
const NPM_EXE: &str = "@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & \"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe\"   %*\r\n";

/// npm 6, still written by older installs: two launch lines, the node one last.
const NPM_OLD: &str = "@IF EXIST \"%~dp0\\node.exe\" (\r\n  \"%~dp0\\node.exe\"  \"%~dp0\\node_modules\\npm\\bin\\npm-cli.js\" %*\r\n) ELSE (\r\n  @SETLOCAL\r\n  @SET PATHEXT=%PATHEXT:;.JS;=;%\r\n  node  \"%~dp0\\node_modules\\npm\\bin\\npm-cli.js\" %*\r\n)\r\n";

/// What pnpm writes for a global bin.
const PNPM: &str = "@SETLOCAL\r\n@IF NOT DEFINED NODE_PATH (\r\n  @SET \"NODE_PATH=C:\\Users\\a\\AppData\\Local\\pnpm\\global\\5\\node_modules\\.pnpm\\node_modules\"\r\n) ELSE (\r\n  @SET \"NODE_PATH=C:\\x;%NODE_PATH%\"\r\n)\r\n@IF EXIST \"%~dp0\\node.exe\" (\r\n  @SET \"_prog=%~dp0\\node.exe\"\r\n) ELSE (\r\n  @SET \"_prog=node\"\r\n  @SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\n@\"%_prog%\"  \"%~dp0\\global\\5\\node_modules\\@openai\\codex\\bin\\codex.js\" %*\r\n";

/// A shim of a packaged pnpm: `.exe` through `%~dp0`.
const PNPM_EXE: &str = "@echo off\r\n\"%~dp0\\pnpm.exe\" %*\r\n";

fn at(dir: &Path, parts: &[&str]) -> PathBuf {
    parts.iter().fold(dir.to_path_buf(), |p, part| p.join(part))
}

#[test]
fn an_npm_shim_runs_node_on_its_script() {
    let dir = Path::new("/apps/npm");
    assert_eq!(
        parse(NPM, dir),
        Some(Plan::Node {
            flags: vec![],
            script: at(
                dir,
                &["node_modules", "@openai", "codex", "bin", "codex.js"]
            )
        })
    );
}

#[test]
fn a_flag_in_the_launch_line_is_kept() {
    let dir = Path::new("/apps/npm");
    assert_eq!(
        parse(NPM_FLAG, dir),
        Some(Plan::Node {
            flags: vec!["--no-warnings".into()],
            script: at(dir, &["node_modules", "opencode-ai", "bin", "opencode.mjs"])
        })
    );
}

#[test]
fn an_npm_shim_of_a_packaged_program_runs_the_exe() {
    let dir = Path::new("/apps/npm");
    assert_eq!(
        parse(NPM_EXE, dir),
        Some(Plan::Exe(at(
            dir,
            &[
                "node_modules",
                "@anthropic-ai",
                "claude-code",
                "bin",
                "claude.exe"
            ]
        )))
    );
}

#[test]
fn the_old_npm_shim_reads_the_same() {
    let dir = Path::new("/apps/npm");
    assert_eq!(
        parse(NPM_OLD, dir),
        Some(Plan::Node {
            flags: vec![],
            script: at(dir, &["node_modules", "npm", "bin", "npm-cli.js"])
        })
    );
}

#[test]
fn a_pnpm_shim_reads_through_its_percent_tilde_folder() {
    let dir = Path::new("/apps/pnpm");
    assert_eq!(
        parse(PNPM, dir),
        Some(Plan::Node {
            flags: vec![],
            script: at(
                dir,
                &[
                    "global",
                    "5",
                    "node_modules",
                    "@openai",
                    "codex",
                    "bin",
                    "codex.js"
                ]
            )
        })
    );
    assert_eq!(
        parse(PNPM_EXE, dir),
        Some(Plan::Exe(at(dir, &["pnpm.exe"])))
    );
}

#[test]
fn a_folder_with_a_space_and_arabic_letters_stays_one_path() {
    let dir = Path::new("/Users/علي أحمد/AppData/Roaming/npm");
    let Some(Plan::Node { script, .. }) = parse(NPM, dir) else {
        panic!("an npm shim")
    };
    assert!(script.starts_with(dir));
    assert!(script.ends_with("codex.js"));
}

#[test]
fn what_is_not_a_shim_is_not_parsed() {
    let dir = Path::new("/apps/npm");
    for text in [
        "",
        "garbage \u{0}\u{1} not a batch file",
        "#!/bin/sh\nexec node \"$basedir/node_modules/codex/bin/codex.js\" \"$@\"\n",
        "@echo off\r\necho hello\r\n",
        // another variable, a drive letter, a stray argument, a script that is not node's, a shell word
        "\"%_prog%\" \"%APPDATA%\\x\\x.js\" %*",
        "\"%_prog%\" \"C:\\x\\x.js\" %*",
        "\"%_prog%\" \"%dp0%\\x.js\" extra %*",
        "\"%_prog%\" \"%dp0%\\x.txt\" %*",
        "\"%_prog%\" & \"%dp0%\\x.js\" %*",
        "\"%dp0%\\x.bat\" %*",
        "\"%dp0%\\x.exe\" --flag %*",
        "\"%dp0%\" %*",
    ] {
        assert_eq!(parse(text, dir), None, "{text:?}");
    }
}

/// A fake npm folder with a space and Arabic letters, a shim and its script.
fn layout(shim: &str, script: &[&str]) -> (tempfile::TempDir, PathBuf, PathBuf) {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().join("npm مجلد test");
    let script = at(&dir, script);
    fs::create_dir_all(script.parent().unwrap()).unwrap();
    fs::write(&script, "").unwrap();
    let cmd = dir.join("codex.cmd");
    fs::write(&cmd, shim).unwrap();
    (tmp, cmd, script)
}

const CODEX_JS: [&str; 5] = ["node_modules", "@openai", "codex", "bin", "codex.js"];

#[test]
fn a_shim_starts_the_node_beside_it_with_its_script() {
    let (_tmp, cmd, script) = layout(NPM, &CODEX_JS);
    let node = cmd.parent().unwrap().join("node.exe");
    fs::write(&node, "").unwrap();
    assert_eq!(
        command_for_in(&cmd, &[]),
        (node, vec![script.into_os_string()])
    );
}

#[test]
fn a_shim_without_a_node_beside_it_takes_one_from_the_folders() {
    let (tmp, cmd, script) = layout(NPM, &CODEX_JS);
    let tools = tmp.path().join("tools");
    fs::create_dir_all(&tools).unwrap();
    fs::write(tools.join("node.exe"), "").unwrap();
    assert_eq!(
        command_for_in(&cmd, std::slice::from_ref(&tools)),
        (tools.join("node.exe"), vec![script.into_os_string()])
    );
    // no node anywhere: the shim itself is the last resort
    assert_eq!(
        command_for_in(&cmd, &[]),
        (cmd.clone(), Vec::<OsString>::new())
    );
}

#[test]
fn a_packaged_program_is_started_directly() {
    let (_tmp, cmd, exe) = layout(
        NPM_EXE,
        &[
            "node_modules",
            "@anthropic-ai",
            "claude-code",
            "bin",
            "claude.exe",
        ],
    );
    assert_eq!(command_for_in(&cmd, &[]), (exe, Vec::<OsString>::new()));
}

#[test]
fn a_target_that_is_missing_leaves_the_shim() {
    let (_tmp, cmd, script) = layout(NPM, &CODEX_JS);
    fs::remove_file(script).unwrap();
    assert_eq!(
        command_for_in(&cmd, &[]),
        (cmd.clone(), Vec::<OsString>::new())
    );
}

#[test]
fn a_big_or_unknown_shim_and_other_files_are_returned_unchanged() {
    let (_tmp, cmd, _) = layout(NPM, &CODEX_JS);
    fs::write(cmd.parent().unwrap().join("node.exe"), "").unwrap();
    let same = |p: &Path| (p.to_path_buf(), Vec::<OsString>::new());
    // a shim over the cap is not read
    fs::write(&cmd, format!("{}{NPM}", "REM padding\r\n".repeat(2000))).unwrap();
    assert_eq!(command_for_in(&cmd, &[]), same(&cmd));
    // garbage
    fs::write(&cmd, [0xff, 0xfe, 0, 1, 2]).unwrap();
    assert_eq!(command_for_in(&cmd, &[]), same(&cmd));
    // a file that is not there
    let gone = cmd.with_file_name("gone.cmd");
    assert_eq!(command_for_in(&gone, &[]), same(&gone));
    // not a .cmd: never read, never changed
    let exe = cmd.with_file_name("codex.exe");
    fs::write(&exe, NPM).unwrap();
    assert_eq!(command_for_in(&exe, &[]), same(&exe));
    let bare = cmd.with_file_name("codex");
    fs::write(&bare, NPM).unwrap();
    assert_eq!(command_for_in(&bare, &[]), same(&bare));
}

#[test]
fn a_byte_order_mark_and_an_upper_case_extension_still_read() {
    let (_tmp, cmd, script) = layout(&format!("\u{feff}{NPM}"), &CODEX_JS);
    let upper = cmd.with_file_name("CODEX.CMD");
    fs::rename(&cmd, &upper).unwrap();
    let node = upper.parent().unwrap().join("node.exe");
    fs::write(&node, "").unwrap();
    assert_eq!(
        command_for_in(&upper, &[]),
        (node, vec![script.into_os_string()])
    );
}

/// The real thing, on Windows only: an npm layout whose prompt carries everything a batch file cannot.
#[cfg(windows)]
mod windows {
    use super::*;
    use crate::driver::{find_binary, search_dirs};

    const PRINT_ARGS: &str = "process.stdout.write(JSON.stringify(process.argv.slice(2)))";

    fn fake_npm() -> (tempfile::TempDir, PathBuf) {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("npm مجلد test");
        let script = at(&dir, &CODEX_JS);
        fs::create_dir_all(script.parent().unwrap()).unwrap();
        fs::write(&script, PRINT_ARGS).unwrap();
        // npm writes the three: the Unix shell script first among them.
        fs::write(
            dir.join("codex"),
            "#!/bin/sh\nexec node \"$basedir/node_modules/@openai/codex/bin/codex.js\" \"$@\"\n",
        )
        .unwrap();
        fs::write(dir.join("codex.cmd"), NPM).unwrap();
        fs::write(dir.join("codex.ps1"), "# powershell shim\n").unwrap();
        (tmp, dir)
    }

    #[test]
    fn the_extensionless_shell_script_cannot_be_spawned() {
        let (_tmp, dir) = fake_npm();
        assert!(
            std::process::Command::new(dir.join("codex"))
                .arg("hi")
                .output()
                .is_err(),
            "a Unix script is not a Windows program"
        );
    }

    /// The other tests read shim texts written down here; this one asks the npm on this computer to write one.
    #[test]
    fn a_cli_installed_by_the_real_npm_starts_with_a_prompt_of_several_lines() {
        let dirs = search_dirs();
        let Some(npm) = find_binary("npm", &dirs) else {
            assert!(std::env::var_os("CI").is_none(), "CI has npm");
            return eprintln!("npm is not installed here: skipped");
        };
        let tmp = tempfile::tempdir().unwrap();
        let pkg = tmp.path().join("pkg");
        let prefix = tmp.path().join("npm global");
        fs::create_dir_all(&pkg).unwrap();
        fs::create_dir_all(&prefix).unwrap();
        fs::write(
            pkg.join("package.json"),
            r#"{"name":"kun-shim-probe","version":"1.0.0","bin":{"kun-shim-probe":"cli.js"}}"#,
        )
        .unwrap();
        fs::write(
            pkg.join("cli.js"),
            format!("#!/usr/bin/env node\n{PRINT_ARGS}"),
        )
        .unwrap();
        // Files only, no registry: `--install-links` copies the folder the way a download would land.
        let out = std::process::Command::new(npm)
            .args([
                "install",
                "--global",
                "--offline",
                "--install-links",
                "--no-audit",
                "--no-fund",
                "--prefix",
            ])
            .arg(&prefix)
            .arg(&pkg)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );

        let found = find_binary("kun-shim-probe", std::slice::from_ref(&prefix)).unwrap();
        assert_eq!(found, prefix.join("kun-shim-probe.cmd"));
        let (program, lead) = command_for_in(&found, &dirs);
        assert!(
            program.ends_with("node.exe"),
            "node runs it, not the .cmd: {program:?} for {}",
            fs::read_to_string(&found).unwrap()
        );
        let sent = ["-p", "first line\nsecond \"line\"\nالسطر الثالث"];
        let out = std::process::Command::new(program)
            .args(&lead)
            .args(sent)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
        let got: Vec<String> = serde_json::from_slice(&out.stdout).unwrap();
        assert_eq!(got, sent);
    }

    #[test]
    fn find_binary_picks_the_cmd_and_every_argument_arrives_unchanged() {
        let (_tmp, dir) = fake_npm();
        let found = find_binary("codex", std::slice::from_ref(&dir)).unwrap();
        assert_eq!(
            found,
            dir.join("codex.cmd"),
            "never the extensionless script"
        );

        let mut dirs = search_dirs();
        dirs.insert(0, dir);
        let Some(node) = find_binary("node", &dirs) else {
            return eprintln!("node is not installed here: skipped");
        };
        let (program, lead) = command_for_in(&found, &dirs);
        assert_eq!(program, node, "node, not the shim");

        let sent = [
            "a b",
            "say \"hi\" now",
            "%PATH% and %USERPROFILE%",
            "مرحبا بالعالم",
            "one\ntwo\r\nthree",
            "q&r|s^t<u>v",
            "plain",
        ];
        let out = std::process::Command::new(program)
            .args(&lead)
            .args(sent)
            .output()
            .unwrap();
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
        let got: Vec<String> = serde_json::from_slice(&out.stdout).unwrap();
        assert_eq!(got, sent);
    }
}
