//! Would the person's own Claude speak sooner than kun's route, and be as right? (machine#318). The app's real client asks
//! kun, and a kept-open Claude process gets the same spoken-style prompt, turn about, on questions with one known answer.
//! Claude has no look-ups and no hand-off, and its process is already running. Put a brief as long as the real one in FILE, or
//! it has less to read than kun does.
//!
//! `KUN_TRIAL_SYSTEM=FILE cargo test --lib talk_trial -- --ignored --nocapture`; FILE holds kun's `TALK_SYSTEM` and a brief.

use std::{
    sync::{Arc, atomic::AtomicBool},
    time::Instant,
};

use super::{super::converse::io::{BrainEvent, BrainRequest}, once};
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
        cancel: Arc::new(AtomicBool::new(false)),
    };
    let (mut said, from) = (Said::default(), Instant::now());
    let got = once(&req, &mut |e| {
        if let BrainEvent::Delta(t) = e {
            said.add(from, &t);
        }
    })
    .await;
    if let Err(why) = got {
        println!("kun failed: {}", why.code());
    }
    said
}

async fn claude(warm: &mut Warm, text: &str) -> Said {
    let (mut said, from) = (Said::default(), Instant::now());
    if let Err(e) = warm.ask(text, None, &mut |t| said.add(from, &t)).await {
        println!("claude failed: {e}");
    }
    said
}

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
    let mut gains: Vec<i128> = Vec::new();
    for (lang, set) in [("en", EN), ("ar", AR)] {
        let end = if lang == "ar" { "Answer this turn in Sudanese Arabic." } else { "Answer this turn in English." };
        let mut warm = Warm::start("sonnet", &format!("{system}\n\nYou have no tools here.\n\n{end}")).unwrap();
        // The first turn of each side opens its connection and is not counted.
        let _ = (kun("hello", lang).await, claude(&mut warm, "hello").await);
        let (mut a, mut b, mut right) = (vec![], vec![], [0, 0]);
        for (i, (q, want)) in set.iter().enumerate() {
            // Turn about, so neither side is always second.
            let (k, c) = if i % 2 == 0 {
                let k = kun(q, lang).await;
                (k, claude(&mut warm, q).await)
            } else {
                let c = claude(&mut warm, q).await;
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
            a.push(k);
            b.push(c);
        }
        row(&format!("{lang} kun"), &a, right[0]);
        row(&format!("{lang} sonnet"), &b, right[1]);
    }
    gains.sort_unstable();
    println!("Sonnet sooner by (first word, paired, {} turns): median {} ms, from {} to {}; sooner in {}", gains.len(), gains[gains.len() / 2], gains[0], gains[gains.len() - 1], gains.iter().filter(|g| **g > 0).count());
}
