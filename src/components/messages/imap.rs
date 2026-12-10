//! The real IMAP wire: implicit TLS to Namecheap Private Email through rustls (the OS trust
//! store), one short session per call, every call under a timeout. Nothing is logged.

use async_imap::types::Flag;
use futures_util::StreamExt as _;

use super::{
    model::{Creds, FolderRole, MailError, MailFolder, PAGE_SIZE, SNIPPET_FETCH_BYTES},
    pool::with_session,
    session::{expunge_uid, finish, gather, has_capability, list_folders, role_name},
    wire::{FolderStatus, Imap, Raw, RawPage},
};

pub(super) use super::session::{bounded, command_error, open};

pub struct RealImap;

impl Imap for RealImap {
    async fn login(&self, c: &Creds) -> Result<(), MailError> {
        bounded(async {
            let mut s = open(c).await?;
            let _ = s.logout().await;
            Ok(())
        })
        .await
    }

    async fn folders(&self, c: &Creds) -> Result<Vec<MailFolder>, MailError> {
        bounded(async { with_session(c, &mut 0, |s| Box::pin(list_folders(s))).await }).await
    }

    async fn page(&self, c: &Creds, folder: &str, page: u32, criteria: Option<&str>) -> Result<RawPage, MailError> {
        bounded(async {
            let mut connect_ms = 0;
            let (folder, criteria) = (folder.to_owned(), criteria.map(str::to_owned));
            let started = std::time::Instant::now();
            let mut out = with_session(c, &mut connect_ms, |s| {
                let (folder, criteria) = (folder.clone(), criteria.clone());
                Box::pin(async move {
                let exists = s.examine(&folder).await.map_err(|e| command_error(&e))?.exists;
                let skip = page.saturating_mul(PAGE_SIZE);
                let query = format!("(UID FLAGS BODYSTRUCTURE BODY.PEEK[]<0.{SNIPPET_FETCH_BYTES}>)");
                let mut total = exists;
                let mut items = Vec::new();
                // The set to fetch: a range of sequence numbers for the plain folder, uids for a search.
                let set = if let Some(crit) = criteria.as_deref() {
                    let mut uids: Vec<u32> = s.uid_search(crit).await.map_err(|e| command_error(&e))?.into_iter().collect();
                    uids.sort_unstable_by(|a, b| b.cmp(a));
                    total = u32::try_from(uids.len()).unwrap_or(u32::MAX);
                    let slice: Vec<String> = uids.iter().skip(skip as usize).take(PAGE_SIZE as usize).map(u32::to_string).collect();
                    (!slice.is_empty()).then(|| (true, slice.join(",")))
                } else if exists > skip {
                    let hi = exists - skip;
                    let lo = hi.saturating_sub(PAGE_SIZE - 1).max(1);
                    Some((false, format!("{lo}:{hi}")))
                } else {
                    None
                };
                if let Some((by_uid, set)) = set {
                    items = if by_uid {
                        gather(s.uid_fetch(set, query).await.map_err(|e| command_error(&e))?).await?
                    } else {
                        gather(s.fetch(set, query).await.map_err(|e| command_error(&e))?).await?
                    };
                    items.sort_by_key(|r| std::cmp::Reverse(r.uid));
                }
                Ok(RawPage { total, items, ..RawPage::default() })
            })})
            .await?;
            let all = u32::try_from(started.elapsed().as_millis()).unwrap_or(u32::MAX);
            out.connect_ms = connect_ms;
            out.fetch_ms = all.saturating_sub(connect_ms);
            Ok(out)
        })
        .await
    }

    async fn fetch(&self, c: &Creds, folder: &str, uid: u32, mark_seen: bool) -> Result<Raw, MailError> {
        bounded(async {
            let folder = folder.to_owned();
            with_session(c, &mut 0, |s| {
                let folder = folder.clone();
                Box::pin(async move {
                s.select(&folder).await.map_err(|e| command_error(&e))?;
                let found = {
                    let mut stream =
                        s.uid_fetch(uid.to_string(), "(UID FLAGS BODY.PEEK[])").await.map_err(|e| command_error(&e))?;
                    let mut found = None;
                    while let Some(f) = stream.next().await {
                        let f = f.map_err(|e| command_error(&e))?;
                        if let Some(body) = f.body() {
                            let seen = f.flags().any(|fl| matches!(fl, Flag::Seen));
                            let answered = f.flags().any(|fl| matches!(fl, Flag::Answered));
                            found = Some(Raw { uid, seen, answered, attach: false, bytes: body.to_vec() });
                        }
                    }
                    found
                };
                let raw = found.ok_or(MailError::Failed)?;
                if mark_seen && !raw.seen {
                    finish(s.uid_store(uid.to_string(), "+FLAGS (\\Seen)").await.map_err(|e| command_error(&e))?).await?;
                }
                Ok(Raw { seen: mark_seen || raw.seen, ..raw })
            })})
            .await
        })
        .await
    }

    async fn counts(&self, c: &Creds) -> Result<Vec<FolderStatus>, MailError> {
        bounded(async {
            with_session(c, &mut 0, |s| Box::pin(async move {
                let mut rows = Vec::new();
                for f in list_folders(s).await? {
                    let r = match s.status(&f.name, "(MESSAGES UNSEEN)").await {
                        Ok(st) => Ok((st.exists, st.unseen.unwrap_or(0))),
                        Err(e) => Err(command_error(&e)),
                    };
                    rows.push((f.name, r));
                }
                Ok(rows)
            }))
            .await
        })
        .await
    }

    async fn unseen(&self, c: &Creds) -> Result<u32, MailError> {
        bounded(async {
            let mut s = open(c).await?;
            let st = s.status("INBOX", "(UNSEEN)").await.map_err(|e| command_error(&e))?;
            let _ = s.logout().await;
            Ok(st.unseen.unwrap_or(0))
        })
        .await
    }

    async fn set_seen(&self, c: &Creds, folder: &str, uid: u32, seen: bool) -> Result<(), MailError> {
        bounded(async {
            let mut s = open(c).await?;
            s.select(folder).await.map_err(|e| command_error(&e))?;
            let op = if seen { "+FLAGS (\\Seen)" } else { "-FLAGS (\\Seen)" };
            finish(s.uid_store(uid.to_string(), op).await.map_err(|e| command_error(&e))?).await?;
            let _ = s.logout().await;
            Ok(())
        })
        .await
    }

    async fn set_answered(&self, c: &Creds, folder: &str, uid: u32) -> Result<(), MailError> {
        bounded(async {
            let mut s = open(c).await?;
            s.select(folder).await.map_err(|e| command_error(&e))?;
            finish(s.uid_store(uid.to_string(), "+FLAGS (\\Answered)").await.map_err(|e| command_error(&e))?).await?;
            let _ = s.logout().await;
            Ok(())
        })
        .await
    }

    async fn move_to(&self, c: &Creds, folder: &str, uid: u32, to: FolderRole) -> Result<(), MailError> {
        bounded(async {
            let mut s = open(c).await?;
            let target = role_name(&mut s, to).await?;
            if target == folder {
                return Err(MailError::Failed);
            }
            s.select(folder).await.map_err(|e| command_error(&e))?;
            if has_capability(&mut s, "MOVE").await? {
                s.uid_mv(uid.to_string(), &target).await.map_err(|e| command_error(&e))?;
            } else {
                s.uid_copy(uid.to_string(), &target).await.map_err(|e| command_error(&e))?;
                expunge_uid(&mut s, uid).await?;
            }
            let _ = s.logout().await;
            Ok(())
        })
        .await
    }

    async fn remove(&self, c: &Creds, folder: &str, uid: u32) -> Result<(), MailError> {
        bounded(async {
            let mut s = open(c).await?;
            s.select(folder).await.map_err(|e| command_error(&e))?;
            expunge_uid(&mut s, uid).await?;
            let _ = s.logout().await;
            Ok(())
        })
        .await
    }

    async fn file_sent(&self, c: &Creds, raw: &[u8]) -> Result<(), MailError> {
        bounded(async {
            let mut s = open(c).await?;
            let name = role_name(&mut s, FolderRole::Sent).await?;
            s.append(&name, Some("(\\Seen)"), None, raw).await.map_err(|e| command_error(&e))?;
            let _ = s.logout().await;
            Ok(())
        })
        .await
    }
}
