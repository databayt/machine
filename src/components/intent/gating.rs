use super::{
    categories::{classify, missing_info},
    engine::Engine,
    fold::{Folded, correct, js_words, words_of},
    folded::FVocab,
    points::{HAND_PICKED, LEAN_HOME, PICK_MIN_MARGIN, PICK_MIN_SCORE, PROBE_MIN_WORDS},
    route::{asks_to_act, match_formula, pick_route, repo_of},
    shapes::{Gate, GateInput},
    task::{TaskCategory, TaskDepartment, TaskFormula, TaskInput, TaskRepo, TaskSource, TaskSpec},
};
use crate::pack::guest;

const REPO_FILES: &[&str] = &["readme", "changelog", "dockerfile", "makefile"];
/// What a repository holds. A PDF, a sheet or a clip is anybody's.
const REPO_ENDINGS: &[&str] = &["md", "mdx", "ts", "tsx", "js", "jsx", "mjs", "json", "css", "html", "rs", "toml", "yml", "yaml", "sql", "prisma", "py", "sh"];

/// The text names a file of a repository: `README`, `src/app/page.tsx`. A site's address is not one.
fn names_file(text: &str) -> bool {
    text.split(|c: char| c.is_whitespace() || "`\"'(),،؛;:«»".contains(c)).map(|w| w.trim_end_matches(['.', '?', '؟', '!'])).any(|w| {
        let name = w.rsplit('/').next().unwrap_or(w);
        REPO_FILES.iter().any(|f| name.eq_ignore_ascii_case(f))
            || (!w.contains("//") && name.rsplit_once('.').is_some_and(|(stem, end)| !stem.is_empty() && REPO_ENDINGS.contains(&end.to_ascii_lowercase().as_str())))
    })
}

impl Engine {
    /// Capture → correct → keywords → score → route. Deterministic; the same input gives the same gate.
    #[must_use]
    pub fn run_gate(&self, v: &FVocab, i: &GateInput<'_>) -> Gate {
        self.run_gate_without(v, i, None)
    }

    /// One ordinary word ("edit", "invoice") argues for `away` while the sentence as a whole reads like `home`: the request
    /// stays where the person is. A file of a repository named in Tech says the same more surely: "edit the title in README.md" is no
    /// film. The same word may count as a skill and as a sub, so words are counted, not reasons.
    fn one_word_away(&self, text: &str, home: &str, away: &str, why: &[String], without: Option<&str>) -> bool {
        let mut said = why.iter().map(|w| w.rsplit(':').next().unwrap_or(w).to_lowercase());
        let Some(first) = said.next() else { return false };
        first != "learned" && said.all(|w| w == first) && ((home == "tech" && names_file(text)) || self.learned.lean(&words_of(text), home, away, without).is_some_and(|l| l >= LEAN_HOME))
    }

    /// [`Engine::run_gate`] for an exam: `without` is the department of a question the engine has learned from, so it is
    /// read as if it had never been seen.
    pub(super) fn run_gate_without(&self, v: &FVocab, i: &GateInput<'_>, without: Option<&str>) -> Gate {
        let corrected = correct(i.raw, &v.dict);
        let f = Folded::new(&corrected.text);
        let addr = self.address_of(&corrected.text);
        let mut s = self.score_depts(&f, v, addr);
        // This very message, word for word, was moved by the person: it goes where they put it, unless it names an address.
        let taught = v.taught.get(&f.toks).or_else(|| v.taught.get(&words_of(i.raw))).filter(|d| addr.is_none() && self.pack(d).is_some());
        if let Some(d) = taught {
            s.why = vec!["taught".to_owned()];
            (s.score, s.margin) = (s.score.max(PICK_MIN_SCORE), s.margin.max(PICK_MIN_MARGIN));
            s.dept = Some(d.clone());
        }
        // The whole sentence, weighed by what kun's labelled questions teach. Never past an address, nor past what this
        // person taught: a learned phrase that led here, or a department marked wrong for these words.
        if addr.is_none()
            && taught.is_none()
            && !s.why.iter().any(|w| w.starts_with("phrase:"))
            && let Some(d) = self.learned.instead(&words_of(&corrected.text), s.dept.as_deref(), without)
            && !v.misroutes.iter().any(|m| m.from == d && f.has(&m.words))
        {
            s.why = vec!["learned".to_owned()];
            (s.score, s.margin) = (s.score.max(PICK_MIN_SCORE), s.margin.max(PICK_MIN_MARGIN));
            s.dept = Some(d.to_owned());
        }
        if taught.is_none() && addr.is_none() && s.dept.as_deref().is_some_and(|d| d != i.selected_dept && self.one_word_away(&corrected.text, i.selected_dept, d, &s.why, without)) {
            s.dept = None;
        }
        // A department a repo brings has no words of its own to score, so any word would move the message out of it: what is
        // typed there stays there.
        let held = guest::repo_of_department(i.selected_dept).is_some();
        if held {
            (s.dept, s.score, s.margin) = (None, Default::default(), Default::default());
            s.why.clear();
            s.scores.0.clear();
        }
        let used = s.dept.clone().unwrap_or_else(|| i.selected_dept.to_owned());
        let pack = self.pack(&used);
        let formula = pack.and_then(|p| match_formula(&f, p));
        let named = formula.and_then(|fm| fm.route.as_deref()).and_then(|r| pack.and_then(|p| p.routes.iter().find(|x| x.id == r)));
        let route = named.or_else(|| pick_route(&corrected.text, pack));
        let skills = self.match_skills(&corrected.text, &used, i.hidden).into_iter().take(3).map(|m| m.name).collect();
        let work_repo = i.repo.filter(|r| !r.is_empty()).map(str::to_owned);
        let sub = self.pick_sub(&f, &used, formula.map(|fm| fm.id.as_str()), addr);
        let loose = js_words(&corrected.text).count() < PROBE_MIN_WORDS || (s.dept.is_none() && !held);
        Gate {
            source: i.source.to_owned(),
            raw: i.raw.to_owned(),
            act: asks_to_act(&corrected.text),
            corrected: corrected.text,
            fixes: corrected.fixes,
            dept: s.dept,
            used_dept: used,
            score: s.score,
            margin: s.margin,
            why: s.why,
            route: route.map(|r| r.id.clone()),
            mode: route.and_then(|r| r.mode.clone()),
            agent: route.and_then(|r| r.agent.clone()).or_else(|| pack.and_then(|p| p.lead.clone())),
            lane: route.and_then(|r| r.lane.clone()),
            skills,
            repo: repo_of(&f, pack, i.repo),
            work_repo,
            repo_named: repo_of(&f, pack, None),
            formula: formula.map(|fm| fm.id.clone()),
            sub,
            loose,
            scores: s.scores,
        }
    }

}

impl Engine {
    /// The structured task of one send, from the gate's result.
    #[must_use]
    pub fn build_task(&self, gate: &Gate, input: &TaskInput<'_>) -> TaskSpec {
        let folded = Folded::new(&gate.corrected);
        let cat = classify(&folded, &self.categories);
        let work = gate.work_repo.clone();
        let named = gate.repo_named.clone();
        let mismatch = matches!((&work, &named), (Some(working), Some(other)) if other != working);
        let mut assumptions = Vec::new();
        if gate.dept.is_none() {
            assumptions.push(format!("{HAND_PICKED}{}, the one picked by hand, because the words did not decide", gate.used_dept));
        }
        if work.is_none() && named.is_none() {
            assumptions.push("No repository is selected".to_owned());
        }
        if mismatch {
            assumptions.push(format!("The text mentions {}, but the working repository is {}", named.as_deref().unwrap_or_default(), work.as_deref().unwrap_or_default()));
        }
        let refined = input.refined.filter(|r| !r.is_empty());
        let brief = input.rewritten_by == Some("front");
        if refined.is_some() {
            assumptions.push(if brief { "The request was rewritten into a brief by the front layer before it was sent" } else { "The request was rewritten by refine before it was sent" }.to_owned());
        }
        let src = |kind: &str, value: Option<&str>, authority| TaskSource { kind: kind.to_owned(), value: value.map(str::to_owned), authority };
        let mut sources = vec![src(&gate.source, None, "explicit"), src("department", Some(&gate.used_dept), if gate.dept.is_none() { "selected" } else { "inferred" })];
        if let Some(working) = &work {
            sources.push(src("repo", Some(working), "selected"));
        }
        if let Some(other) = &named {
            sources.push(src("repo-mention", Some(other), "inferred"));
        }
        if let Some(formula) = &gate.formula {
            sources.push(src("formula", Some(formula), "inferred"));
        }
        if refined.is_some() {
            sources.push(src(if brief { "brief" } else { "refine" }, None, "inferred"));
        }
        for title in input.attachments {
            sources.push(src("attachment", Some(title), "provided"));
        }
        let repo = work.clone().or_else(|| named.clone());
        TaskSpec {
            version: 1,
            id: input.id.to_owned(),
            original: gate.raw.clone(),
            corrected: gate.corrected.clone(),
            refined: input.refined.map(str::to_owned),
            sources,
            department: TaskDepartment { id: gate.used_dept.clone(), sub: gate.sub.clone(), by: if gate.dept.is_none() { "selected" } else { "words" } },
            repo: TaskRepo { working: work, named, mismatch },
            category: cat.map(|c| TaskCategory { id: c.id.clone(), version: c.version }),
            formula: TaskFormula { id: gate.formula.clone(), by: if gate.formula.is_some() { "department" } else { "pack" } },
            assumptions,
            missing: missing_info(&folded, cat, repo.as_deref(), !input.attachments.is_empty()),
            act: gate.act,
        }
    }

}

#[cfg(test)]
mod tests {
    use super::names_file;

    #[test]
    fn a_repositorys_file_is_told_from_anybodys() {
        for yes in ["change the title in README.md", "أضف سطراً في README يقول", "fix `src/app/page.tsx`, please", "what is in package.json?", "Dockerfile"] {
            assert!(names_file(yes), "{yes}");
        }
        for no in ["cut the reel", "send the offer.pdf", "open https://example.com/x.html", "the license fee", "a contributing school", "e.g. this", ".md"] {
            assert!(!names_file(no), "{no}");
        }
    }
}
