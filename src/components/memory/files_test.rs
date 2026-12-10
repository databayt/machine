use std::fs;

use super::*;

#[test]
fn dates_are_civil_utc() {
    assert_eq!(ymd(0), "1970-01-01");
    assert_eq!(ymd(951_782_400), "2000-02-29");
    assert_eq!(ymd(1_000_000_000), "2001-09-09");
    assert_eq!(ymd(1_000_000_000 + 79_000), "2001-09-09");
}

#[test]
fn a_fact_file_is_read_with_its_frontmatter_and_why_and_how() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("feedback_one_video_file.md");
    fs::write(&p, "---\nname: feedback-one-video-file\ndescription: Tutorial videos are ONE file per flow\nmetadata:\n  type: feedback\n---\n\n**One video per flow.**\n\n**Why:** three variants piled up.\n\n**How to apply:** overwrite the path.\n").unwrap();
    let r = parse(&p, "me").unwrap();
    assert_eq!((r.title.as_str(), r.kind.as_str(), r.slug.as_str()), ("feedback one video file", "feedback", "feedback-one-video-file"));
    assert!(r.body.starts_with("Tutorial videos are ONE file per flow\n\n**One video per flow.**"));
    assert_eq!(r.why.as_deref(), Some("three variants piled up."));
    assert_eq!(r.how.as_deref(), Some("overwrite the path."));
    assert_eq!(r.source.as_deref(), Some(p.display().to_string().as_str()));
    assert_eq!(r.importance, 3);
    assert!(!r.pinned && r.valid_to.is_none());
}

#[test]
fn top_level_type_dept_and_importance_are_read() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("a.md");
    fs::write(&p, "---\nname: Pilot price\ntype: project\ndept: sales\nimportance: 5\npinned: true\nvalid_to: 1700000000\nsuperseded_by: pilot-price-2\n---\nbody").unwrap();
    let r = parse(&p, "org").unwrap();
    assert_eq!((r.kind.as_str(), r.dept.as_deref(), r.importance, r.pinned), ("project", Some("sales"), 5, true));
    assert_eq!((r.valid_to, r.superseded_slug.as_deref(), r.title.as_str()), (Some(1_700_000_000), Some("pilot-price-2"), "Pilot price"));
}

#[test]
fn a_file_without_frontmatter_uses_its_heading_and_an_empty_file_is_skipped() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("Notes_2026.md");
    fs::write(&p, "# قرار التسعير\n\nنخفض السعر.").unwrap();
    let r = parse(&p, "me").unwrap();
    assert_eq!((r.title.as_str(), r.kind.as_str(), r.slug.as_str()), ("قرار التسعير", "reference", "notes-2026"));
    let empty = dir.path().join("empty.md");
    fs::write(&empty, "---\nname: x\n---\n\n").unwrap();
    assert!(parse(&empty, "me").is_none());
}

#[test]
fn scan_lists_markdown_and_leaves_the_index_out() {
    let dir = tempfile::tempdir().unwrap();
    for n in ["b.md", "a.md", "MEMORY.md", "memory.md", "c.txt"] {
        fs::write(dir.path().join(n), "x").unwrap();
    }
    fs::create_dir(dir.path().join("sub.md")).unwrap();
    let names: Vec<String> = scan(dir.path()).iter().map(|p| p.file_name().unwrap().to_string_lossy().into_owned()).collect();
    assert_eq!(names, ["a.md", "b.md"]);
    assert_eq!(scan(&dir.path().join("missing")).len(), 0);
}

#[test]
fn the_hash_ignores_spacing_case_and_arabic_spelling() {
    assert_eq!(content_hash("Pilot Price", "24  SAR\na student"), content_hash("pilot price", "24 sar a student"));
    assert_eq!(content_hash("المدرسة", "أحمد"), content_hash("المدرسه", "احمد"));
    assert_ne!(content_hash("a", "24"), content_hash("a", "25"));
}

#[test]
fn slugs_are_kebab_and_never_empty() {
    assert_eq!(slugify("feedback_One Video.File"), "feedback-one-video-file");
    assert_eq!(slugify("مدرسة"), "fact");
    assert_eq!(slugify(&"a".repeat(100)).len(), 64);
}

#[test]
fn a_front_key_is_replaced_or_added() {
    let t = "---\nname: x\npinned: false\n---\n\nbody\n";
    assert_eq!(set_front(t, "pinned", "true"), "---\nname: x\npinned: true\n---\n\nbody\n");
    assert_eq!(set_front(t, "valid_to", "5"), "---\nname: x\npinned: false\nvalid_to: 5\n---\n\nbody\n");
    assert_eq!(set_front("plain", "pinned", "true"), "---\npinned: true\n---\n\nplain");
}

#[test]
fn an_update_section_goes_at_the_end() {
    let t = append_update("---\nname: x\n---\n\nold\n", "2026-12-10", " new ", Some("because"), None);
    assert_eq!(t, "---\nname: x\n---\n\nold\n\n## Update 2026-12-10\n\nnew\n\n**Why:** because\n");
}

#[test]
fn a_rendered_file_reads_back_the_same() {
    let dir = tempfile::tempdir().unwrap();
    let p = dir.path().join("x.md");
    write_atomic(&p, &render("Pilot price", "project", Some("sales"), 4, "**24 SAR a student.** Minimum 6,000.", Some("trial"), Some("quote it"))).unwrap();
    let r = parse(&p, "me").unwrap();
    assert_eq!((r.title.as_str(), r.kind.as_str(), r.dept.as_deref(), r.importance), ("Pilot price", "project", Some("sales"), 4));
    assert_eq!((r.why.as_deref(), r.how.as_deref()), (Some("trial"), Some("quote it")));
    assert!(!dir.path().join("x.md.tmp").exists());
}

#[test]
fn a_taken_name_gets_a_number() {
    let dir = tempfile::tempdir().unwrap();
    assert_eq!(free_path(dir.path(), "a"), dir.path().join("a.md"));
    fs::write(dir.path().join("a.md"), "x").unwrap();
    assert_eq!(free_path(dir.path(), "a"), dir.path().join("a-2.md"));
}
