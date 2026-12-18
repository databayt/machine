use std::path::PathBuf;

use serde_json::json;
use tokio::sync::watch;

use super::{
    context::{self, Env, MEMORY_CAP},
    skills::{self, Skill, SkillTool},
};
use crate::agent::tool::{Tool, ToolCtx};

fn tmp(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("kun-context-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn write(p: &std::path::Path, text: &str) {
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    std::fs::write(p, text).unwrap();
}

#[test]
fn today_is_a_calendar_date() {
    let t = context::today();
    assert_eq!(t.len(), 10);
    assert!(t.starts_with("20"), "{t}");
    assert_eq!(&t[4..5], "-");
}

#[test]
fn the_branch_is_read_from_head() {
    let d = tmp("branch");
    write(&d.join(".git/HEAD"), "ref: refs/heads/feature/x\n");
    std::fs::create_dir_all(d.join("sub/deep")).unwrap();
    assert_eq!(context::git_branch(&d.join("sub/deep")).as_deref(), Some("feature/x"));
    write(&d.join(".git/HEAD"), "0123456789abcdef\n");
    assert_eq!(context::git_branch(&d).as_deref(), Some("detached at 01234567"));
    assert_eq!(context::git_branch(&tmp("nogit")), None);
    // a linked worktree: `.git` is a file naming the real folder
    let w = tmp("worktree");
    write(&w.join("real/HEAD"), "ref: refs/heads/wt\n");
    write(&w.join("app/.git"), &format!("gitdir: {}\n", w.join("real").display()));
    assert_eq!(context::git_branch(&w.join("app")).as_deref(), Some("wt"));
}

#[test]
fn memory_walks_from_the_folder_up_to_home() {
    let home = tmp("mem-home");
    let cwd = home.join("work/app");
    write(&home.join(".claude/CLAUDE.md"), "USER RULES");
    write(&home.join("CLAUDE.md"), "HOME RULES");
    write(&home.join("work/AGENTS.md"), "WORK AGENTS");
    write(&cwd.join("CLAUDE.md"), "APP RULES");
    write(&cwd.join("AGENTS.md"), "   \n");
    write(&home.parent().unwrap().join(format!("outside-{}.md", std::process::id())), "never");
    let m = context::memory(&cwd, Some(&home), MEMORY_CAP);
    let at = |s: &str| m.find(s).unwrap_or_else(|| panic!("{s} missing in {m}"));
    assert!(at("USER RULES") < at("HOME RULES") && at("HOME RULES") < at("WORK AGENTS") && at("WORK AGENTS") < at("APP RULES"), "outermost first:\n{m}");
    assert!(m.contains("<memory path=\""));
    assert!(!m.contains("never"));
    assert_eq!(context::memory(&tmp("mem-empty"), Some(&tmp("mem-empty-home")), MEMORY_CAP), "");
}

#[test]
fn memory_outside_home_reads_only_the_folder_and_user_file() {
    let (home, cwd) = (tmp("mem-h2"), tmp("mem-elsewhere"));
    write(&home.join(".claude/CLAUDE.md"), "U");
    write(&cwd.join("CLAUDE.md"), "C");
    write(&cwd.parent().unwrap().join("CLAUDE.md"), "PARENT");
    let m = context::memory(&cwd, Some(&home), MEMORY_CAP);
    assert!(m.contains('U') && m.contains("\nC\n") && !m.contains("PARENT"), "{m}");
}

#[test]
fn memory_is_capped_in_characters_not_bytes() {
    let d = tmp("mem-cap");
    // Arabic: two bytes a character. A byte cut would split one and panic or corrupt it.
    write(&d.join("CLAUDE.md"), &"بسم الله ".repeat(8_000));
    write(&d.join("AGENTS.md"), &"ع".repeat(30_000));
    let m = context::memory(&d, None, 25_000);
    let body: usize = m.chars().filter(|c| *c != '\n').count();
    assert!(body < 25_000 + 1500, "wrapper and notes add little: {body}");
    assert!(m.contains("[cut: file too long]"));
    assert!(m.matches("<memory path").count() >= 1);
    let one = context::memory(&d, None, 100);
    assert!(one.chars().count() < 600, "a tiny cap keeps the prompt tiny: {}", one.chars().count());
    assert!(String::from_utf8(one.into_bytes()).is_ok());
}

#[test]
fn memory_stops_when_the_budget_is_used() {
    let d = tmp("mem-budget");
    write(&d.join("CLAUDE.md"), &"x".repeat(60));
    write(&d.join("AGENTS.md"), "second");
    let m = context::memory(&d, None, 60);
    assert!(m.contains("left out"), "{m}");
    assert!(!m.contains("second"));
}

#[test]
fn environment_names_the_folder_and_model() {
    let d = tmp("env");
    write(&d.join(".git/HEAD"), "ref: refs/heads/main\n");
    let e = context::environment(&Env { cwd: &d, home: None, model: "code", os: "macos", today: "2026-12-09" });
    assert!(e.contains(&d.display().to_string()) && e.contains("macos") && e.contains("2026-12-09") && e.contains("Model: code") && e.contains("Git branch: main"), "{e}");
}

#[test]
fn blocks_hold_prompt_environment_memory_skills_and_hook_context() {
    let d = tmp("blocks");
    write(&d.join("CLAUDE.md"), "be kind");
    write(&d.join(".claude/skills/greet/SKILL.md"), "---\nname: greet\ndescription: Say hello\n---\nBody");
    let found = skills::discover(&d, None);
    let b = context::blocks(&Env { cwd: &d, home: None, model: "m", os: "linux", today: "2026-12-09" }, &found, &["from a hook".to_owned(), "  ".to_owned()]);
    assert_eq!(b.len(), 5, "{b:#?}");
    assert!(b[0].starts_with("You are Kun's agent"));
    assert!(b[1].starts_with("<environment>") && b[2].contains("be kind") && b[3].contains("- greet: Say hello") && b[4] == "from a hook");
}

#[test]
fn frontmatter_in_every_shape() {
    let (n, d, body) = skills::parse("---\nname: a\ndescription: \"Quoted: with a colon\"\n---\nBody here");
    assert_eq!((n.as_deref(), d.as_deref(), body.as_str()), (Some("a"), Some("Quoted: with a colon"), "Body here"));
    let (_, d, _) = skills::parse("---\nname: b\ndescription: >\n  folded one\n  folded two\nother: x\n---\nB");
    assert_eq!(d.as_deref(), Some("folded one folded two"));
    let (n, d, body) = skills::parse("no frontmatter\nat all");
    assert_eq!((n, d, body.as_str()), (None, None, "no frontmatter\nat all"));
    let (n, _, _) = skills::parse("---\nname: c\nnever closed");
    assert_eq!(n, None, "an unclosed block is not frontmatter");
}

#[tokio::test]
async fn skills_are_listed_capped_and_loaded_by_name() {
    let home = tmp("sk-home");
    let cwd = tmp("sk-cwd");
    write(&home.join(".claude/skills/alpha/SKILL.md"), "---\nname: alpha\ndescription: User alpha\n---\nuser body");
    write(&home.join(".claude/skills/beta/SKILL.md"), "---\ndescription: No name, folder is the name\n---\nbeta body");
    write(&home.join(".claude/skills/empty/notes.txt"), "no SKILL.md here");
    write(&cwd.join(".claude/skills/alpha/SKILL.md"), "---\nname: alpha\ndescription: Project alpha\n---\nproject body: عربي");
    let found = skills::discover(&cwd, Some(&home));
    let names: Vec<&str> = found.iter().map(|s| s.name.as_str()).collect();
    assert_eq!(names, ["alpha", "beta"]);
    assert_eq!(found[0].description, "Project alpha", "the folder's skill replaces the user's");

    let all = skills::listing(&found, 10_000);
    assert!(all.contains("- alpha: Project alpha\n") && all.contains("- beta: No name"), "{all}");
    let many: Vec<Skill> = (0..200).map(|i| Skill { name: format!("s{i}"), description: "d".repeat(300), dir: PathBuf::new() }).collect();
    let capped = skills::listing(&many, 2_000);
    assert!(capped.chars().count() < 2_400 + 2_000, "{}", capped.chars().count());
    assert!(capped.contains("Also available by name: ") && capped.contains("s199"));
    assert!(capped.lines().next().unwrap().chars().count() < 130, "one line each, clipped");

    let tool = SkillTool::new(found);
    let ctx = ToolCtx::new(cwd.clone(), watch::channel(false).1);
    let out = tool.run(&ctx, json!({"name": "alpha"})).await;
    assert!(!out.is_error);
    let crate::agent::model::ResultBlock::Text { text } = &out.content[0] else { panic!("not text") };
    assert!(text.contains("project body: عربي") && !text.contains("description:"), "{text}");
    let missing = tool.run(&ctx, json!({"name": "../../etc/passwd"})).await;
    assert!(missing.is_error, "only listed names are looked up");
    assert!(tool.read_only());
}

#[cfg(unix)]
#[test]
fn a_symlinked_skill_folder_is_found() {
    let (home, store) = (tmp("sk-link-home"), tmp("sk-link-store"));
    write(&store.join("linked/SKILL.md"), "---\nname: linked\ndescription: via symlink\n---\nx");
    std::fs::create_dir_all(home.join(".claude/skills")).unwrap();
    std::os::unix::fs::symlink(store.join("linked"), home.join(".claude/skills/linked")).unwrap();
    let found = skills::discover(&tmp("sk-link-cwd"), Some(&home));
    assert_eq!(found.iter().map(|s| s.name.as_str()).collect::<Vec<_>>(), ["linked"]);
}

#[test]
fn standing_rules_are_loaded_last_and_rules_for_some_files_are_pointed_at() {
    let home = tmp("rules-home");
    let cwd = home.join("app");
    write(&home.join(".claude/rules/b.md"), "# Work on main");
    write(&home.join(".claude/rules/a.md"), "---\ntitle: x\n---\n\nMentions paths: in prose");
    write(&home.join(".claude/rules/rust/rust.md"), "---\npaths: [\"**/*.rs\"]\n---\nRUST ONLY");
    write(&home.join(".claude/rules/notes.txt"), "NOT A RULE");
    write(&cwd.join("CLAUDE.md"), "APP RULES");
    let m = context::memory(&cwd, Some(&home), MEMORY_CAP);
    let at = |s: &str| m.find(s).unwrap_or_else(|| panic!("{s} missing in {m}"));
    assert!(at("APP RULES") < at("in prose") && at("in prose") < at("Work on main"), "{m}");
    assert!(!m.contains("RUST ONLY") && !m.contains("NOT A RULE") && m.contains("(1 more rules under"), "{m}");
}
