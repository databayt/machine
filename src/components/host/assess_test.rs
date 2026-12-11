use super::{assess::*, types::*};

#[test]
fn swap_usage_is_read_in_gigabytes() {
    let t = "total = 2048.00M  used = 1536.00M  free = 512.00M  (encrypted)";
    assert_eq!(parse_swap_used_gb(t), Some(1.5));
    assert_eq!(parse_swap_used_gb("total = 4.00G  used = 3.50G  free = 0.50G"), Some(3.5));
    assert_eq!(parse_swap_used_gb("nonsense"), None);
}

#[test]
fn the_battery_counts_only_off_the_charger() {
    let on = "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t24%; discharging; 1:10 remaining";
    assert_eq!(parse_battery_pct(on), Some(24));
    let ac = "Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t24%; charging; 1:10 remaining";
    assert_eq!(parse_battery_pct(ac), None);
    assert_eq!(parse_battery_pct("Now drawing from 'AC Power'"), None);
}

#[test]
fn the_heaviest_agent_is_picked_among_our_own_children() {
    let ps = "\
  10     1  900000 /Applications/Kun.app/machine
  11    10  300000 /usr/local/bin/claude --print
  12    10  500000 /opt/bin/opencode run
  13    11   20000 /bin/zsh -c ls
  99     1 9000000 /usr/local/bin/claude --other-terminal
";
    let h = heaviest_agent(ps, 10).unwrap();
    assert_eq!((h.name.as_str(), h.rss_mb), ("opencode", 488));
    assert_eq!(heaviest_agent(ps, 12), None);
}

fn fine() -> HostReading {
    HostReading {
        free_disk_gb: Some(80.0),
        memory_pressure: Some(1),
        swap_used_gb: Some(1.0),
        battery_pct: None,
        heaviest: Some(Heaviest { name: "claude".into(), rss_mb: 900 }),
    }
}

#[test]
fn a_healthy_computer_has_no_notice() {
    assert_eq!(assess(&fine()).problems, Vec::<String>::new());
}

#[test]
fn one_notice_covers_every_problem_and_names_the_agent_for_memory() {
    let r = HostReading { free_disk_gb: Some(4.0), memory_pressure: Some(2), battery_pct: Some(12), ..fine() };
    let n = assess(&r);
    assert_eq!(n.problems, ["disk", "memory", "battery"]);
    assert_eq!(n.heaviest.unwrap().name, "claude");
}

#[test]
fn the_agent_is_not_named_when_memory_is_fine() {
    let n = assess(&HostReading { free_disk_gb: Some(4.0), ..fine() });
    assert_eq!(n.problems, ["disk"]);
    assert_eq!(n.heaviest, None);
}

#[test]
fn heavy_swap_alone_is_a_memory_problem_and_the_limits_are_exclusive() {
    assert_eq!(assess(&HostReading { swap_used_gb: Some(9.0), ..fine() }).problems, ["memory"]);
    let edge = HostReading { free_disk_gb: Some(10.0), battery_pct: Some(30), ..fine() };
    assert_eq!(assess(&edge).problems, Vec::<String>::new());
}
