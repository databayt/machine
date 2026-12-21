use super::{new_today, out, suggest, words};

/// Reads the real kun with this computer's token and changes nothing: the shapes the app parses are the ones kun really answers.
#[tokio::test]
#[ignore = "talks to the real kun"]
async fn sales_live_reads_every_new_route() {
    let api = crate::network::api::HttpApi::from_process().expect("client");
    let (out, new, funnel, openers, waiting) = tokio::join!(out::out(&api), new_today::new_today(&api, 14), words::funnel(&api), words::openers(&api, None), suggest::suggestions(&api));
    let (out, new, funnel, openers, waiting) = (out.expect("out"), new.expect("new"), funnel.expect("funnel"), openers.expect("openers"), waiting.expect("suggestions"));
    println!("out lanes {:?}, sent {:?}", out.as_ref().map(|o| o.lanes.len()), out.as_ref().map(|o| o.lanes.iter().map(|l| l.sent.len()).sum::<usize>()));
    println!("new {:?}", new.brands.iter().map(|b| (b.brand.as_str(), b.total, b.rows.len(), b.reachable)).collect::<Vec<_>>());
    println!("funnel {:?}, openers {}, suggestions {}", funnel.iter().map(|b| (b.brand.as_str(), b.stages.len())).collect::<Vec<_>>(), openers.len(), waiting.len());
    assert!(out.is_some_and(|o| !o.lanes.is_empty()), "no push from sales-sync yet");
    assert_eq!(new.brands.len(), 3);
    assert!(new.brands.iter().all(|b| b.total == 0 || !b.rows.is_empty()), "a count with no rows");
    assert!(!funnel.is_empty() && funnel.iter().all(|b| !b.stages.is_empty()));
    assert!(openers.len() > 100 && openers.iter().all(|x| !x.text.is_empty()));
}
