use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};

use super::model::{FolderRole, MailFolder};

/// The role a special-use flag names (`\\Sent`, as the server wrote it).
fn role_from_flag(attrs: &[String]) -> Option<FolderRole> {
    attrs.iter().find_map(|a| match a.to_ascii_lowercase().as_str() {
        "\\sent" => Some(FolderRole::Sent),
        "\\trash" => Some(FolderRole::Trash),
        "\\drafts" => Some(FolderRole::Drafts),
        "\\archive" | "\\all" => Some(FolderRole::Archive),
        "\\junk" => Some(FolderRole::Junk),
        _ => None,
    })
}

/// The role a well-known name suggests.
fn role_from_name(name: &str) -> Option<FolderRole> {
    let n = name.to_lowercase();
    let n = n.strip_prefix("inbox.").or_else(|| n.strip_prefix("inbox/")).unwrap_or(&n);
    match n {
        "inbox" => Some(FolderRole::Inbox),
        "sent" | "sent items" | "sent messages" | "sent mail" => Some(FolderRole::Sent),
        "trash" | "deleted items" | "deleted messages" | "bin" => Some(FolderRole::Trash),
        "drafts" | "draft" => Some(FolderRole::Drafts),
        "archive" | "archives" => Some(FolderRole::Archive),
        "junk" | "spam" | "junk email" | "junk e-mail" | "bulk mail" => Some(FolderRole::Junk),
        _ => None,
    }
}

/// Decodes IMAP's modified UTF-7 (`&AOk-` is `é`) so a folder reads in its own letters.
#[must_use]
pub fn decode_utf7(name: &str) -> String {
    let mut out = String::new();
    let mut rest = name;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        let tail = &rest[i + 1..];
        let Some(end) = tail.find('-') else {
            return name.to_owned();
        };
        let enc = &tail[..end];
        if enc.is_empty() {
            out.push('&');
        } else {
            let std: String = enc.replace(',', "/");
            let padded = format!("{std}{}", "=".repeat((4 - std.len() % 4) % 4));
            let Ok(bytes) = BASE64.decode(padded) else {
                return name.to_owned();
            };
            let units: Vec<u16> = bytes.as_chunks::<2>().0.iter().map(|c| u16::from_be_bytes(*c)).collect();
            out.push_str(&String::from_utf16_lossy(&units));
        }
        rest = &tail[end + 1..];
    }
    out.push_str(rest);
    out
}

/// The folders of a LIST (`\\Noselect` ones left out). A special-use flag decides a role; a
/// well-known name decides it only when no folder carries that role by flag.
#[must_use]
pub fn folders_of(names: &[(Vec<String>, String)]) -> Vec<MailFolder> {
    let usable: Vec<&(Vec<String>, String)> =
        names.iter().filter(|(attrs, _)| !attrs.iter().any(|a| a.eq_ignore_ascii_case("\\Noselect"))).collect();
    let by_flag: Vec<Option<FolderRole>> = usable.iter().map(|(a, _)| role_from_flag(a)).collect();
    let mut out: Vec<MailFolder> = Vec::new();
    for (i, (_, name)) in usable.iter().enumerate() {
        let label = decode_utf7(name);
        let guess = role_from_name(&label);
        let role = by_flag[i].or(match guess {
            Some(r) if r == FolderRole::Inbox || !by_flag.contains(&Some(r)) => Some(r),
            _ => None,
        });
        out.push(MailFolder { name: (*name).clone(), label, role: role.unwrap_or(FolderRole::Other) });
    }
    // INBOX first, then the rest in the order of their roles, then the others by name.
    let rank = |r: FolderRole| match r {
        FolderRole::Inbox => 0,
        FolderRole::Drafts => 1,
        FolderRole::Sent => 2,
        FolderRole::Archive => 3,
        FolderRole::Junk => 4,
        FolderRole::Trash => 5,
        FolderRole::Other => 6,
    };
    out.sort_by(|a, b| rank(a.role).cmp(&rank(b.role)).then_with(|| a.label.to_lowercase().cmp(&b.label.to_lowercase())));
    out
}

/// The server's name for the folder with `role`.
#[must_use]
pub fn pick_role(folders: &[MailFolder], role: FolderRole) -> Option<String> {
    folders.iter().find(|f| f.role == role).map(|f| f.name.clone())
}
