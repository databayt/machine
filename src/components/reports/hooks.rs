//! The outside world of a tick, behind one trait: the two models, GitHub (reading and acting), the notification and the fix run.
//! The loop is written against it, so a test runs a whole tick with a fake and counts what it would have done. [`Real`] is the
//! only implementation the app uses.

use std::{collections::HashMap, future::Future};

use super::{
    act::{self, Said, Source},
    classify::classify,
    config::Config,
    fix::{Fixer, start_fix},
    github::{Info, gh, labels_args, open_reports, parse_infos, view_args},
    judge::combine,
    notify,
    types::{Facts, Issue, Line, Outcome},
};

pub trait Hooks: Sync {
    /// The report's words judged: `None` when no model answered.
    fn judge(&self, text: &str, facts: &Facts, cfg: &Config) -> impl Future<Output = Option<(Said, Outcome)>> + Send;
    /// Every issue of a repo (open or closed) by number, with its labels.
    fn infos(&self, repo: &str) -> impl Future<Output = Result<HashMap<u32, Info>, String>> + Send;
    /// One issue's state and labels, read fresh.
    fn info(&self, repo: &str, number: u32) -> impl Future<Output = Result<Option<Info>, String>> + Send;
    /// GitHub's search for the open `report` issues of these repos, and the repos that could not be read.
    fn search(&self, repos: &[String]) -> impl Future<Output = (Vec<Issue>, Vec<String>)> + Send;
    /// Changes GitHub for the line's verdict (the labels, the comment, the close, the fix run).
    fn act(&self, cfg: &Config, line: &Line, said: &Said, src: Source, fixer: &Fixer) -> impl Future<Output = Result<(), String>> + Send;
    fn notify(&self, held: usize) -> impl Future<Output = ()> + Send;
    fn start_fix(&self, fixer: &Fixer);
    /// Who runs fixes from this computer: able only when it has what a fix needs.
    fn fixer(&self, cfg: &Config, login: &str, proxy: Option<(String, String)>) -> Fixer;
}

pub struct Real;

impl Hooks for Real {
    async fn judge(&self, text: &str, facts: &Facts, cfg: &Config) -> Option<(Said, Outcome)> {
        let (two_b, haiku) = classify(text).await;
        if two_b.is_none() && haiku.is_none() {
            return None;
        }
        let out = combine(two_b.as_ref().map(|l| &l.answer), haiku.as_ref().map(|l| &l.answer), facts, cfg);
        Some((Said { two_b, haiku }, out))
    }

    async fn infos(&self, repo: &str) -> Result<HashMap<u32, Info>, String> {
        gh(&labels_args(repo)).await.and_then(|j| parse_infos(&j))
    }

    async fn info(&self, repo: &str, number: u32) -> Result<Option<Info>, String> {
        Ok(parse_infos(&gh(&view_args(repo, number)).await?)?.remove(&number))
    }

    async fn search(&self, repos: &[String]) -> (Vec<Issue>, Vec<String>) {
        open_reports(repos).await
    }

    async fn act(&self, cfg: &Config, line: &Line, said: &Said, src: Source, fixer: &Fixer) -> Result<(), String> {
        act::ensure_labels(&line.repo, &cfg.lead).await;
        act::run(&act::plan_with(line.verdict, cfg, &line.repo, line.number, said, src), fixer).await
    }

    async fn notify(&self, held: usize) {
        notify::held(held).await;
    }

    fn start_fix(&self, fixer: &Fixer) {
        start_fix(fixer);
    }

    fn fixer(&self, cfg: &Config, login: &str, proxy: Option<(String, String)>) -> Fixer {
        Fixer::here(cfg, login, proxy)
    }
}
