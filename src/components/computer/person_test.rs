use std::sync::{Arc, Mutex};

use tokio::sync::oneshot;

use super::{super::approver::{Approver as _, Ask}, Asked, Person, Question};

/// Says what it is told to, or nothing.
struct Says(Option<bool>, Mutex<Vec<String>>, Mutex<Vec<oneshot::Sender<bool>>>);

impl Person for Says {
    fn ask(&self, id: u64, q: Question, answer: oneshot::Sender<bool>) {
        self.1.lock().unwrap().push(format!("ask {id} {q:?}"));
        match self.0 {
            Some(a) => answer.send(a).unwrap(),
            None => self.2.lock().unwrap().push(answer),
        }
    }
    fn forget(&self, id: u64) {
        self.1.lock().unwrap().push(format!("forget {id}"));
    }
}

fn screen() -> Ask {
    Ask::FullControl { reason: String::new(), provider: String::new() }
}

#[tokio::test]
async fn nobody_there_is_a_no_and_so_is_no() {
    assert!(Asked::default().decide(screen()).await.is_err());
    for (says, want) in [(Some(true), true), (Some(false), false)] {
        let a = Asked::default();
        let p = Arc::new(Says(says, Mutex::default(), Mutex::default()));
        a.set(p.clone());
        assert_eq!(a.decide(screen()).await.is_ok(), want);
        assert_eq!(*p.1.lock().unwrap(), ["ask 0 Screen", "forget 0"]);
    }
}

#[tokio::test(start_paused = true)]
async fn silence_is_a_no_and_a_dropped_question_is_taken_away() {
    let a = Asked::default();
    let p = Arc::new(Says(None, Mutex::default(), Mutex::default()));
    a.set(p.clone());
    assert_eq!(a.decide(screen()).await, Err("the person did not answer".to_owned()));
    drop(tokio::time::timeout(std::time::Duration::from_secs(1), a.decide(screen())).await);
    assert_eq!(p.1.lock().unwrap().last().unwrap(), "forget 1");
}
