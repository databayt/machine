use std::path::PathBuf;

use serde_json::json;

use super::{
    command::{segments, spec_matches},
    permissions::{Decision::{self, Allow, Ask, Deny}, Mode, Permissions, Rule, Rules, normalize, our_name},
    settings::Settings,
};

fn rules(allow: &[&str], ask: &[&str], deny: &[&str]) -> Rules {
    let p = |l: &[&str]| l.iter().map(|r| Rule::parse(r).unwrap()).collect();
    Rules { allow: p(allow), ask: p(ask), deny: p(deny) }
}

fn perms(mode: Mode, r: Rules) -> Permissions {
    Permissions::new(mode, r, PathBuf::from("/work/app"), Some(PathBuf::from("/home/me")))
}

fn kind(d: &Decision) -> &'static str {
    match d {
        Allow => "allow",
        Ask(_) => "ask",
        Deny(_) => "deny",
    }
}

fn bash(c: &str) -> serde_json::Value {
    json!({"command": c})
}

#[test]
fn modes_parse_in_every_spelling() {
    for (s, m) in [("plan", Mode::Plan), ("default", Mode::Default), ("acceptEdits", Mode::AcceptEdits), ("accept_edits", Mode::AcceptEdits), ("accept-edits", Mode::AcceptEdits), ("auto", Mode::Auto), ("bypassPermissions", Mode::Auto)] {
        assert_eq!(Mode::parse(s), Some(m), "{s}");
    }
    assert_eq!(Mode::parse("yolo"), None);
}

#[test]
fn rule_names_map_to_ours() {
    assert_eq!(our_name("Bash"), "bash");
    assert_eq!(our_name("WebFetch"), "web_fetch");
    assert_eq!(our_name("Glob"), "glob");
    assert_eq!(our_name("mcp__a__b"), "mcp__a__b");
    assert!(Rule::parse("Bash(unclosed").is_none());
    assert!(Rule::parse("").is_none());
}

#[test]
fn bash_prefix_exact_and_glob() {
    assert!(spec_matches("git status:*", "git status"));
    assert!(spec_matches("git status:*", "git status -s"));
    assert!(!spec_matches("git status:*", "git statusx"));
    assert!(!spec_matches("git status:*", "git"));
    assert!(spec_matches("npm test", "npm test"));
    assert!(!spec_matches("npm test", "npm test -- x"));
    assert!(spec_matches("git * --amend", "git add --amend"));
    assert!(!spec_matches("git * --amend", "git add"));
}

#[test]
fn shell_lines_split_into_simple_commands() {
    assert_eq!(segments("git status && rm -rf x"), ["git status", "rm -rf x"]);
    assert_eq!(segments("a | b; c || d &\ne"), ["a", "b", "c", "d", "e"]);
    assert_eq!(segments("echo $(rm x)"), ["echo", "rm x"]);
    assert_eq!(segments("echo `whoami`"), ["echo", "whoami"]);
    assert_eq!(segments("echo 'a && b' \"c ; d\""), ["echo 'a && b' \"c ; d\""]);
    assert_eq!(segments("FOO=1 BAR=2 rm x"), ["rm x"]);
    assert!(segments("echo \"$(rm x)\"").contains(&"rm x".to_owned()), "a substitution inside double quotes still runs");
}

#[test]
fn allow_needs_every_segment_but_deny_needs_one() {
    let p = perms(Mode::Default, rules(&["Bash(git status:*)"], &[], &["Bash(rm:*)"]));
    assert_eq!(kind(&p.decide("bash", &bash("git status -s"), false)), "allow");
    assert_eq!(kind(&p.decide("bash", &bash("git status && ls"), false)), "ask", "ls has no allow rule");
    assert_eq!(kind(&p.decide("bash", &bash("git status && rm -rf /"), false)), "deny");
    assert_eq!(kind(&p.decide("bash", &bash("echo $(rm x)"), false)), "deny");
    assert_eq!(kind(&p.decide("bash", &bash("FOO=1 rm x"), false)), "deny");
}

#[test]
fn deny_beats_ask_beats_allow() {
    let r = rules(&["Bash"], &["Bash(git push:*)"], &["Bash(git push --force:*)"]);
    let p = perms(Mode::Auto, r);
    assert_eq!(kind(&p.decide("bash", &bash("ls"), false)), "allow");
    assert_eq!(kind(&p.decide("bash", &bash("git push origin"), false)), "ask", "ask beats allow, even in auto");
    assert_eq!(kind(&p.decide("bash", &bash("git push --force origin"), false)), "deny", "deny beats ask");
    let both = perms(Mode::Default, rules(&["Edit(src/**)"], &[], &["Edit(src/**)"]));
    assert_eq!(kind(&both.decide("edit", &json!({"path": "src/a.rs"}), false)), "deny");
}

#[test]
fn path_rules_glob_against_the_folder() {
    let p = perms(Mode::Default, rules(&["Edit(src/**)", "Read(//etc/hosts)", "Read(~/notes/*.md)"], &[], &["Read(.env)", "Edit(secrets/**)"]));
    let d = |t: &str, path: &str| kind(&p.decide(t, &json!({"path": path}), t == "read"));
    assert_eq!(d("edit", "src/a/b.rs"), "allow");
    assert_eq!(d("write", "src/a.rs"), "allow", "an Edit rule covers write too");
    assert_eq!(d("edit", "/work/app/src/a.rs"), "allow");
    assert_eq!(d("edit", "lib/a.rs"), "ask");
    assert_eq!(d("edit", "src/../lib/a.rs"), "ask", "dot-dot cannot slip out of the pattern");
    assert_eq!(d("edit", "src/../../x"), "ask");
    assert_eq!(d("edit", "secrets/k.txt"), "deny");
    assert_eq!(d("read", ".env"), "deny");
    assert_eq!(d("read", "deep/dir/.env"), "deny", "a bare name matches at any depth");
    assert_eq!(d("read", "/etc/hosts"), "allow");
    assert_eq!(d("read", "~/notes/a.md"), "allow");
    assert_eq!(kind(&p.decide("write", &json!({"file_path": "src/x.rs"}), false)), "allow", "file_path is read like path");
}

#[test]
fn normalize_is_lexical() {
    let (cwd, home) = (PathBuf::from("/work/app"), PathBuf::from("/home/me"));
    assert_eq!(normalize("a/./b/../c", &cwd, Some(&home)), "/work/app/a/c");
    assert_eq!(normalize("~/x", &cwd, Some(&home)), "/home/me/x");
    assert_eq!(normalize("/a/../../b", &cwd, None), "/b");
}

#[test]
fn web_fetch_domain_rules() {
    let p = perms(Mode::Default, rules(&["WebFetch(domain:example.com)"], &[], &["WebFetch(domain:evil.test)"]));
    let d = |u: &str| kind(&p.decide("web_fetch", &json!({"url": u}), false));
    assert_eq!(d("https://example.com/a?b=1"), "allow");
    assert_eq!(d("https://docs.example.com/x"), "allow");
    assert_eq!(d("https://notexample.com/"), "ask");
    assert_eq!(d("https://example.com.attacker.test/"), "ask");
    assert_eq!(d("https://evil.test/"), "deny");
    assert_eq!(d("not a url"), "ask");
}

#[test]
fn mcp_rules_by_tool_and_by_server() {
    let p = perms(Mode::Default, rules(&["mcp__files__*", "mcp__one__tool"], &["mcp__files__delete"], &["mcp__bad"]));
    let d = |t: &str| kind(&p.decide(t, &json!({}), false));
    assert_eq!(d("mcp__files__read"), "allow");
    assert_eq!(d("mcp__files__delete"), "ask");
    assert_eq!(d("mcp__one__tool"), "allow");
    assert_eq!(d("mcp__one__other"), "ask");
    assert_eq!(d("mcp__bad__anything"), "deny", "a bare server name covers all its tools");
    assert_eq!(d("mcp__filesx__read"), "ask");
}

#[test]
fn plan_mode_reads_only() {
    let p = perms(Mode::Plan, rules(&["Bash(ls:*)", "Edit(**)"], &[], &[]));
    assert_eq!(kind(&p.decide("read", &json!({"path": "a"}), true)), "allow");
    let write = p.decide("write", &json!({"path": "a", "content": "x"}), false);
    assert!(matches!(&write, Deny(m) if m.contains("plan mode")), "{write:?}");
    assert_eq!(kind(&p.decide("bash", &bash("ls"), false)), "deny", "even an allowed command is refused in plan mode");
    assert_eq!(kind(&p.decide("mcp__a__b", &json!({}), false)), "deny");
    assert_eq!(kind(&p.decide("mcp__a__ro", &json!({}), true)), "allow", "a read-only MCP tool still runs");
}

#[test]
fn mode_defaults() {
    let call = |m: Mode, tool: &str, input: serde_json::Value, ro: bool| kind(&perms(m, Rules::default()).decide(tool, &input, ro));
    assert_eq!(call(Mode::Default, "read", json!({}), true), "allow");
    assert_eq!(call(Mode::Default, "write", json!({"path": "a"}), false), "ask");
    assert_eq!(call(Mode::Default, "bash", bash("ls"), false), "ask");
    assert_eq!(call(Mode::AcceptEdits, "edit", json!({"path": "src/a"}), false), "allow");
    assert_eq!(call(Mode::AcceptEdits, "write", json!({"path": "/work/app/b"}), false), "allow");
    assert_eq!(call(Mode::AcceptEdits, "write", json!({"path": "/elsewhere/b"}), false), "ask", "outside the folder");
    assert_eq!(call(Mode::AcceptEdits, "write", json!({"path": "../b"}), false), "ask");
    assert_eq!(call(Mode::AcceptEdits, "write", json!({"path": "/work/app2/b"}), false), "ask", "a sibling folder is not inside");
    assert_eq!(call(Mode::AcceptEdits, "bash", bash("ls"), false), "ask");
    assert_eq!(call(Mode::AcceptEdits, "mcp__a__b", json!({}), false), "ask");
    assert_eq!(call(Mode::Auto, "bash", bash("rm x"), false), "allow");
}

#[test]
fn settings_merge_in_order_and_skip_noise() {
    let mut s = Settings::default();
    s.merge(r#"{"permissions":{"allow":["Bash(a:*)","Read"],"deny":["Edit(x)"],"defaultMode":"plan"},"model":"opus","env":{"A":"1"}}"#);
    s.merge(r#"{"permissions":{"allow":["Bash(a:*)","Bash(b:*)"],"ask":["Bash(c:*)"],"defaultMode":"acceptEdits"}}"#);
    s.merge(r#"{"permissions":{"defaultMode":"nonsense","allow":["Bad("]}}"#);
    s.merge("not json at all");
    let raws = |l: &[Rule]| l.iter().map(|r| r.raw.clone()).collect::<Vec<_>>();
    assert_eq!(raws(&s.rules.allow), ["Bash(a:*)", "Read", "Bash(b:*)"], "union in file order, no duplicates");
    assert_eq!(raws(&s.rules.deny), ["Edit(x)"]);
    assert_eq!(raws(&s.rules.ask), ["Bash(c:*)"]);
    assert_eq!(s.mode, Some(Mode::AcceptEdits), "the last valid default mode wins");
}

#[test]
fn settings_files_are_read_user_then_project_then_local() {
    let base = std::env::temp_dir().join(format!("kun-policy-settings-{}", std::process::id()));
    let (home, cwd) = (base.join("home"), base.join("proj"));
    for d in [home.join(".claude"), cwd.join(".claude")] {
        std::fs::create_dir_all(d).unwrap();
    }
    std::fs::write(home.join(".claude/settings.json"), r#"{"permissions":{"defaultMode":"plan","allow":["Read"]}}"#).unwrap();
    std::fs::write(cwd.join(".claude/settings.json"), r#"{"permissions":{"defaultMode":"auto","allow":["Bash(p:*)"]}}"#).unwrap();
    std::fs::write(cwd.join(".claude/settings.local.json"), r#"{"permissions":{"defaultMode":"acceptEdits","allow":["Bash(l:*)"]}}"#).unwrap();
    let s = Settings::load(&cwd, Some(&home));
    let raws: Vec<String> = s.rules.allow.iter().map(|r| r.raw.clone()).collect();
    assert_eq!(raws, ["Read", "Bash(p:*)", "Bash(l:*)"]);
    assert_eq!(s.mode, Some(Mode::AcceptEdits));
    assert_eq!(Settings::load(&base.join("none"), None).rules.allow.len(), 0);
    let _ = std::fs::remove_dir_all(&base);
}
