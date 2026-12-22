use super::{Opts, parse, parse_opts};

fn opts(line: &str) -> Result<Opts, String> {
    parse_opts(&line.split_whitespace().map(str::to_owned).collect::<Vec<_>>())
}

#[test]
fn a_heard_file_is_read_clip_by_clip() {
    let raw = "say-en-01 [small]\n  - deploy it\n  + the ploy it\nsay-ar-02 [small]\n  - افتح\n  + افتح.\nbroken-en [small]\n  - only this\n";
    let h = parse(raw);
    assert_eq!(h.iter().map(|x| (x.clip.as_str(), x.lang, x.wrote.as_str())).collect::<Vec<_>>(), [("say-en-01", "en", "the ploy it"), ("say-ar-02", "ar", "افتح.")]);
}

#[test]
fn the_flags_name_a_model_and_a_file() {
    let o = opts("--clean sonnet /x.heard --runs 2 --show").unwrap();
    assert_eq!((o.model.as_str(), o.runs, o.show), ("sonnet", 2, true));
    for bad in ["--clean opus /x", "--clean sonnet", "--clean sonnet /x --runs 0", "--clean sonnet /x --what"] {
        assert!(opts(bad).is_err(), "{bad}");
    }
}
