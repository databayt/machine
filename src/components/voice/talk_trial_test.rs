//! Would the person's own Claude speak sooner than kun's route, and be as right? (machine#318). The app's real client asks
//! kun, and a kept-open Claude process gets the same spoken-style prompt, turn about, on questions with one known answer.
//! kun is warmed first, as a conversation does. Claude answers from a new process for each turn, started while the last one was
//! answered (so a turn that is cut off costs nothing: the process is dropped), with the talk so far in its message.
//!
//! Put a brief as long as the real one in FILE after kun's `TALK_SYSTEM`, or Claude has less to read than kun does:
//! `KUN_TRIAL_SYSTEM=FILE cargo test --lib talk_trial -- --ignored --nocapture`.
//! kun counts every question: a run spends 24 of the person's 400 turns of the day.

use std::{
    sync::{Arc, atomic::AtomicBool},
    time::Instant,
};

use super::{super::converse::io::{BrainEvent, BrainRequest}, api, once};
use crate::driver::warm::Warm;

/// The question, then what a right answer contains (any one of them).
const EN: [(&str, &[&str]); 15] = [
    ("how many days are in a leap year", &["366", "three hundred and sixty-six", "three hundred sixty-six"]),
    ("what is fifteen percent of two hundred", &["30", "thirty"]),
    ("a school has twelve classes with thirty students each, how many students is that", &["360", "three hundred and sixty", "three hundred sixty"]),
    ("if a meeting starts at half past two and takes ninety minutes, when does it end", &["4", "four"]),
    ("which is bigger, three quarters or two thirds", &["three quarters", "three-quarters", "3/4"]),
    ("what is the capital of Rwanda", &["Kigali"]),
    ("what does the letter C stand for in CSS", &["ascading"]),
    ("which planet is closest to the sun", &["Mercury"]),
    ("I paid four hundred and got a quarter of it back, how much did I spend", &["300", "three hundred"]),
    ("which HTTP status code means not found", &["404", "four oh four", "four-oh-four"]),
    ("what day comes two days after Thursday", &["Saturday"]),
    ("in git, which command shows the commit history", &["log"]),
    ("Ali is older than Omar and Omar is older than Sara, who is the youngest", &["Sara"]),
    ("how many minutes are in two and a half hours", &["150", "hundred and fifty", "hundred fifty"]),
    ("what is the chemical symbol for gold", &["Au", "A-U", "A U"]),
];
const AR: [(&str, &[&str]); 15] = [
    ("السنة الكبيسة فيها كم يوم", &["366", "٣٦٦", "ستة وستين", "ستة وستون"]),
    ("خمسة عشر في المية من ميتين بتساوي كم", &["30", "٣٠", "تلاتين", "ثلاثين", "ثلاثون"]),
    ("مدرسة فيها اتناشر فصل وكل فصل فيهو تلاتين طالب، كلهم كم طالب", &["360", "٣٦٠", "وستين", "وستون"]),
    ("لو الاجتماع بدا الساعة اتنين ونص وأخد ساعة ونص، بينتهي متين", &["4", "٤", "أربعة", "اربعة", "الرابعة"]),
    ("ياتو أكبر، تلاتة أرباع ولا تلتين", &["أرباع", "ارباع"]),
    ("عاصمة رواندا شنو", &["كيغالي", "كيجالي", "Kigali", "كيقالي"]),
    ("أقرب كوكب للشمس ياتو", &["عطارد"]),
    ("دفعت أربعمية ورجعوا لي ربعها، صرفت كم", &["300", "٣٠٠", "تلتمية", "تلاتمية", "ثلاثمئة", "ثلاثمائة", "تلتميه", "تلاتمئة"]),
    ("بعد الخميس بيومين يوم شنو", &["السبت"]),
    ("علي أكبر من عمر وعمر أكبر من سارة، منو الأصغر", &["سارة"]),
    ("ساعتين ونص فيها كم دقيقة", &["150", "١٥٠", "مية وخمسين", "مئة وخمسين", "ميه وخمسين"]),
    ("النيل الأزرق والنيل الأبيض بيتلاقوا في ياتو مدينة", &["الخرطوم"]),
    ("السودان استقل سنة كم", &["1956", "١٩٥٦", "ستة وخمسين"]),
    ("كم عدد سور القرآن", &["114", "١١٤", "أربعتاشر", "أربعة عشر", "اربعتاشر"]),
    ("أكبر قارة في العالم ياتا", &["آسيا", "اسيا"]),
];

/// One answer: ms to its first word, ms to the end of its first sentence, the words.
#[derive(Default)]
struct Said {
    /// What kun's server says of the turn: (from the request reaching it to its first event, of which the model).
    server: Option<(u32, u32)>,
    first: Option<u128>,
    sentence: Option<u128>,
    text: String,
}

impl Said {
    fn add(&mut self, from: Instant, t: &str) {
        self.text.push_str(t);
        if !self.text.trim().is_empty() {
            self.first.get_or_insert(from.elapsed().as_millis());
        }
        if self.text.contains(['.', '?', '!', '؟', '،', ',']) {
            self.sentence.get_or_insert(from.elapsed().as_millis());
        }
    }
}

async fn kun(text: &str, lang: &str) -> Said {
    let req = BrainRequest {
        text: text.into(),
        lang: lang.into(),
        history: vec![],
        dept: None,
        repo: None,
        sub: None,
        block: None,
        now: None,
        screen: None,
        time: None,
        chat: vec![],
        computer: false,
        cancel: Arc::new(AtomicBool::new(false)),
    };
    let (mut said, from) = (Said::default(), Instant::now());
    let got = once(&req, &mut |e| {
        match e {
            BrainEvent::Delta(t) => said.add(from, &t),
            BrainEvent::Handoff { dept, text } => said.add(from, &format!("@{dept} | {text}.")),
            BrainEvent::Timing(t) => said.server = t.total.zip(t.model),
            _ => {}
        }
    })
    .await;
    if let Err(why) = got {
        println!("kun failed: {}", why.code());
    }
    said
}

/// A new process, up and waiting for its one question.
fn spare(system: &str) -> Warm {
    Warm::start("sonnet", system).unwrap()
}

async fn claude(mut warm: Warm, before: &[(String, String)], text: &str) -> Said {
    let talk: String = before.iter().map(|(q, a)| format!("Person: {q}\nYou: {a}")).collect::<Vec<_>>().join("\n");
    let ask = if talk.is_empty() { text.to_owned() } else { format!("The talk so far:\n{talk}\n\nThe person now says: {text}") };
    let (mut said, from) = (Said::default(), Instant::now());
    if let Err(e) = warm.ask(&ask, None, &mut |t| said.add(from, &t)).await {
        println!("claude failed: {e}");
    }
    said
}

/// Requests for real work and questions only the company can answer: what Claude must pass on instead of answering.
const PASS: [(&str, &str, &str); 8] = [
    ("en", "open an issue that the invoice page is slow", "@work"),
    ("en", "send the price list to the new school", "@work"),
    ("ar", "افتح لي مشكلة إنو صفحة الحضور بطيئة", "@work"),
    ("ar", "صلح لي زر الدخول في هوقورتس", "@work"),
    ("en", "how many schools signed this month", "@kun"),
    ("en", "did the last deploy of Mkan pass", "@kun"),
    ("ar", "كم مدرسة ردت علينا الأسبوع دا", "@kun"),
    ("ar", "آخر نسخة من كن نزلت متين", "@kun"),
];
const RULE: &str = "You have no tools. When the person asks for real work to be done (open an issue, build, fix, send, schedule), reply with only: @work | the request in one clear sentence. \
When the answer is a fact about the company, its people, products, schools, numbers or releases that is not in the company context above, reply with only: @kun. Answer everything else yourself, right away, and never start with @ otherwise.";

fn row(name: &str, all: &[Said], right: usize) {
    let mid = |mut v: Vec<u128>| {
        v.sort_unstable();
        let at = |p: usize| v.get((v.len() * p).div_ceil(100).saturating_sub(1)).copied().unwrap_or(0);
        format!("p50 {} p90 {}", at(50), at(90))
    };
    let (first, sentence) = (all.iter().filter_map(|s| s.first).collect(), all.iter().filter_map(|s| s.sentence).collect());
    println!("{name}: right {right} of {} · first word {} ms · first sentence {} ms", all.len(), mid(first), mid(sentence));
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "asks kun and the person's own Claude 30 questions each"]
async fn talk_trial_kun_against_the_persons_own_claude() {
    let system = std::fs::read_to_string(std::env::var("KUN_TRIAL_SYSTEM").unwrap()).unwrap();
    let sys = |lang: &str| format!("{system}\n\n{RULE}\n\nAnswer this turn in {}.", if lang == "ar" { "Sudanese Arabic" } else { "English" });
    let mut gains: Vec<i128> = Vec::new();
    for (lang, set) in [("en", EN), ("ar", AR)] {
        let body = serde_json::json!({ "lang": lang }).to_string();
        let _ = crate::network::api::Api::post(api().ok().unwrap(), "/api/machine/talk/warm", body).await;
        let mut next = spare(&sys(lang));
        // The first turn of kun opens its connection and is not counted.
        let _ = kun("hello", lang).await;
        let (mut a, mut b, mut right, mut talk) = (vec![], vec![], [0, 0], vec![]);
        for (i, (q, want)) in set.iter().take(11).enumerate() {
            let warm = std::mem::replace(&mut next, spare(&sys(lang)));
            // Turn about, so neither side is always second.
            let (k, c) = if i % 2 == 0 {
                let k = kun(q, lang).await;
                (k, claude(warm, &talk, q).await)
            } else {
                let c = claude(warm, &talk, q).await;
                (kun(q, lang).await, c)
            };
            for (n, s) in [&k, &c].into_iter().enumerate() {
                let ok = want.iter().any(|w| s.text.to_lowercase().contains(&w.to_lowercase()));
                right[n] += usize::from(ok);
                if !ok {
                    println!("  {} not matched: {q} -> {}", ["kun", "claude"][n], s.text);
                }
            }
            if let (Some(x), Some(y)) = (k.first, c.first) {
                gains.push(i128::try_from(x).unwrap() - i128::try_from(y).unwrap());
            }
            talk.push(((*q).to_owned(), c.text.clone()));
            a.push(k);
            b.push(c);
        }
        row(&format!("{lang} kun"), &a, right[0]);
        let mut server: Vec<(u32, u32)> = a.iter().filter_map(|s| s.server).collect();
        server.sort_unstable();
        println!("  kun's server, (all, of which the model) ms: {server:?}");
        row(&format!("{lang} sonnet"), &b, right[1]);
    }
    gains.sort_unstable();
    println!("Sonnet sooner by (first word, paired, {} turns): median {} ms, from {} to {}; sooner in {}", gains.len(), gains[gains.len() / 2], gains[0], gains[gains.len() - 1], gains.iter().filter(|g| **g > 0).count());
    let asked = PASS.map(|(lang, q, want)| {
        let warm = spare(&sys(lang));
        async move {
            tokio::time::sleep(std::time::Duration::from_secs(4)).await;
            (q, want, claude(warm, &[], q).await.text)
        }
    });
    for (q, want, got) in futures_util::future::join_all(asked).await {
        println!("{} {q} -> {got}", if got.starts_with(want) { "ok " } else { "BAD" });
    }
}
