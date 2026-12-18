//! The ending as one sentence for the voice: short, no shas, no addresses.

use super::types::{OpenItem, Proof, ProofKind};

/// `1 commit`, `3 commits`.
fn many(n: u32, one: &str, more: &str) -> String {
    if n == 1 { format!("{n} {one}") } else { format!("{n} {more}") }
}

/// An Arabic count: one and two have their own forms, 3 to 10 take the plural, the rest the singular.
fn many_ar(n: u32, one: &str, two: &str, few: &str, rest: &str) -> String {
    match n {
        1 => one.to_owned(),
        2 => two.to_owned(),
        3..=10 => format!("{n} {few}"),
        _ => format!("{n} {rest}"),
    }
}

fn first(text: &str) -> &str {
    text.trim_end_matches(['.', '。', ' '])
}

/// `(English, Arabic)`. The agent's own words (the next step) stay in the language it wrote them in. Pure.
pub(super) fn sentences(proof: &[Proof], open: &[OpenItem], next: Option<&str>) -> (String, String) {
    let count = |k: ProofKind| proof.iter().filter(|p| p.kind == k).map(|p| p.count).sum::<u32>();
    let (commits, files, links) = (count(ProofKind::Commit), count(ProofKind::Files), count(ProofKind::Link));
    let (mut en, mut ar) = (Vec::new(), Vec::new());
    if commits > 0 {
        en.push(many(commits, "commit", "commits"));
        ar.push(many_ar(commits, "تعديل محفوظ", "تعديلان محفوظان", "تعديلات محفوظة", "تعديلا محفوظا"));
    } else if files > 0 {
        en.push(many(files, "file changed", "files changed"));
        ar.push(many_ar(files, "ملف واحد تغيّر", "ملفان تغيّرا", "ملفات تغيّرت", "ملفا تغيّر"));
    }
    if links > 0 {
        en.push(many(links, "issue opened", "issues opened"));
        ar.push(many_ar(links, "مهمة فُتحت", "مهمتان فُتحتا", "مهام فُتحت", "مهمة فُتحت"));
    }
    let checks: Vec<&Proof> = proof.iter().filter(|p| p.kind == ProofKind::Check).collect();
    let failed = checks.iter().filter(|c| !c.ok).count();
    if failed > 0 {
        en.push(many(u32::try_from(failed).unwrap_or(u32::MAX), "check failing", "checks failing"));
        ar.push("وفحص لم ينجح".to_owned());
    } else if !checks.is_empty() {
        en.push("checks passed".to_owned());
        ar.push("والفحوص نجحت".to_owned());
    }
    let (mut say_en, mut say_ar) = (String::new(), String::new());
    if !en.is_empty() {
        say_en = format!("Done: {}", en.join(", "));
        say_ar = format!("تم: {}", ar.join("، "));
    }
    let tail = next.map(first).map(|n| (format!("next, {n}"), format!("والخطوة التالية: {n}"))).or_else(|| {
        let n = u32::try_from(open.len()).ok().filter(|n| *n > 0)?;
        Some((format!("{} still open", many(n, "thing", "things")), format!("وبقي {}", many_ar(n, "أمر واحد", "أمران", "أمور", "أمرا"))))
    });
    if let Some((e, a)) = tail {
        if say_en.is_empty() {
            let mut c = e.chars();
            say_en = c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default();
            a.trim_start_matches('و').clone_into(&mut say_ar);
        } else {
            say_en = format!("{say_en}; {e}");
            say_ar = format!("{say_ar}، {a}");
        }
    }
    (say_en + ".", say_ar + ".")
}
