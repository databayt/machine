use super::{TOOLS, prompt};

#[test]
fn the_brief_names_the_vocabulary_first_and_no_name_twice() {
    let words: Vec<String> = ["hogwarts", "Claude", "SHADCN"].map(str::to_owned).to_vec();
    let p = prompt("fix me", &words);
    assert!(p.contains("when meant: hogwarts, Claude, SHADCN, Claude Code"), "{p}");
    assert_eq!(p.to_lowercase().matches("shadcn").count(), 1);
    assert!(p.ends_with("\n\nfix me"));
}

#[test]
fn the_tools_are_named_once() {
    let mut seen: Vec<String> = TOOLS.iter().map(|t| t.to_lowercase()).collect();
    let all = seen.len();
    seen.sort();
    seen.dedup();
    assert_eq!(seen.len(), all);
}
