use super::parse_waiting;

#[test]
fn the_queue_says_how_long_which_machine_and_why() {
    let w = parse_waiting(
        r#"{"now":1000,"config":{"on":true,"repos":["kun"],"delay":300,"lead":"x"},"issues":[
        {"repo":"kun","number":1,"title":"a","author":"x","state":"running","why":"","by":"mac","ready_at":1500,"until":1600,"tries":1,"approved":true},
        {"repo":"kun","number":2,"title":"b","author":"x","state":"asks","why":"which one?","by":"mac","ready_at":10},
        {"repo":"kun","number":3,"title":"c","author":"x","state":"waiting","why":"","by":null,"ready_at":1241},
        {"repo":"kun","number":4,"title":"d","author":"x","state":"waiting","why":"","by":null,"ready_at":900}]}"#,
    )
    .unwrap();
    assert!(w.on);
    assert_eq!(w.issues.iter().map(|i| i.minutes).collect::<Vec<_>>(), [0, 0, 5, 0]);
    assert_eq!(w.issues.iter().map(|i| i.machine.as_deref()).collect::<Vec<_>>(), [Some("mac"), None, None, None]);
    assert_eq!(w.issues[1].why, "which one?");
}

#[test]
fn a_queue_never_switched_on_is_off_and_a_strange_answer_is_an_error() {
    assert!(!parse_waiting(r#"{"now":1,"config":null,"issues":[]}"#).unwrap().on);
    assert!(parse_waiting("<html>").is_err());
}
