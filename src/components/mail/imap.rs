//! The real IMAP wire: implicit TLS to Namecheap Private Email through rustls (the OS trust
//! store), one short session per call, every call under a timeout. Nothing is logged.

use std::{sync::Arc, time::Duration};

use async_imap::{
    Client, Session,
    error::Error as ImapError,
    imap_proto::{BodyStructure, NameAttribute},
    types::Flag,
};
use futures_util::StreamExt as _;
use rustls_platform_verifier::BuilderVerifierExt as _;
use tokio::{net::TcpStream, time::timeout};
use tokio_rustls::{
    TlsConnector,
    client::TlsStream,
    rustls::{ClientConfig, crypto::aws_lc_rs, pki_types::ServerName},
};

use super::{
    model::{Creds, FolderRole, IMAP_HOST, IMAP_PORT, MailError, MailFolder, PAGE_SIZE, SNIPPET_FETCH_BYTES, TIMEOUT_SECS},
    parse::{folders_of, pick_role},
    service::{FolderStatus, Imap, Raw, RawPage},
};

pub struct RealImap;

pub(super) type Conn = Session<TlsStream<TcpStream>>;

fn limit() -> Duration {
    Duration::from_secs(TIMEOUT_SECS)
}

/// A server's NO on login is a wrong password; anything on the wire is "unreachable".
fn login_error(e: &ImapError) -> MailError {
    match e {
        ImapError::No(_) | ImapError::Bad(_) => MailError::BadPassword,
        _ => MailError::Unreachable,
    }
}

pub(super) fn command_error(e: &ImapError) -> MailError {
    match e {
        ImapError::No(_) | ImapError::Bad(_) | ImapError::Parse(_) | ImapError::Validate(_) | ImapError::Append => {
            MailError::Failed
        }
        _ => MailError::Unreachable,
    }
}

fn connector() -> Result<TlsConnector, MailError> {
    let config = ClientConfig::builder_with_provider(Arc::new(aws_lc_rs::default_provider()))
        .with_safe_default_protocol_versions()
        .map_err(|_| MailError::Unreachable)?
        .with_platform_verifier()
        .map_err(|_| MailError::Unreachable)?
        .with_no_client_auth();
    Ok(TlsConnector::from(Arc::new(config)))
}

pub(super) async fn open(c: &Creds) -> Result<Conn, MailError> {
    let tcp = TcpStream::connect((IMAP_HOST, IMAP_PORT)).await.map_err(|_| MailError::Unreachable)?;
    let name = ServerName::try_from(IMAP_HOST).map_err(|_| MailError::Unreachable)?;
    let tls = connector()?.connect(name, tcp).await.map_err(|_| MailError::Unreachable)?;
    let mut client = Client::new(tls);
    // The server speaks first.
    client.read_response().await.map_err(|_| MailError::Unreachable)?.ok_or(MailError::Unreachable)?;
    client.login(&c.address, &c.password).await.map_err(|(e, _)| login_error(&e))
}

pub(super) async fn bounded<T>(f: impl Future<Output = Result<T, MailError>>) -> Result<T, MailError> {
    timeout(limit(), f).await.unwrap_or(Err(MailError::Unreachable))
}

/// A file is attached when a part says `attachment`, or is a bare application part (not a signature).
fn has_file(bs: &BodyStructure<'_>) -> bool {
    match bs {
        BodyStructure::Multipart { bodies, .. } => bodies.iter().any(has_file),
        BodyStructure::Basic { common, .. } => {
            common.disposition.as_ref().is_some_and(|d| d.ty.eq_ignore_ascii_case("attachment"))
                || (common.ty.ty.eq_ignore_ascii_case("application") && !common.ty.subtype.to_ascii_lowercase().contains("signature"))
        }
        BodyStructure::Text { common, .. } | BodyStructure::Message { common, .. } => {
            common.disposition.as_ref().is_some_and(|d| d.ty.eq_ignore_ascii_case("attachment"))
        }
    }
}

/// A LIST attribute as a flag string (`\\Sent`); the standard ones as imap-proto names them.
fn attr_text(a: &NameAttribute<'_>) -> String {
    match a {
        NameAttribute::Extension(e) => e.to_string(),
        NameAttribute::NoSelect => "\\Noselect".to_owned(),
        other => format!("{other:?}"),
    }
}

/// Every folder on the server, with roles.
async fn list_folders(s: &mut Conn) -> Result<Vec<MailFolder>, MailError> {
    let mut names = Vec::new();
    {
        let mut stream = s.list(Some(""), Some("*")).await.map_err(|e| command_error(&e))?;
        while let Some(n) = stream.next().await {
            let n = n.map_err(|e| command_error(&e))?;
            names.push((n.attributes().iter().map(attr_text).collect::<Vec<_>>(), n.name().to_owned()));
        }
    }
    Ok(folders_of(&names))
}

/// The server's name for the folder with `role`.
async fn role_name(s: &mut Conn, role: FolderRole) -> Result<String, MailError> {
    if role == FolderRole::Inbox {
        return Ok("INBOX".to_owned());
    }
    pick_role(&list_folders(s).await?, role).ok_or(MailError::Failed)
}

/// Drains a `STORE`/`FETCH` stream, failing on a server error.
async fn finish<S, T>(stream: S) -> Result<(), MailError>
where
    S: futures_util::Stream<Item = Result<T, ImapError>>,
{
    let mut stream = std::pin::pin!(stream);
    while let Some(r) = stream.next().await {
        r.map_err(|e| command_error(&e))?;
    }
    Ok(())
}

/// The rows of a list FETCH.
async fn gather<S>(stream: S) -> Result<Vec<Raw>, MailError>
where
    S: futures_util::Stream<Item = Result<async_imap::types::Fetch, ImapError>>,
{
    let mut stream = std::pin::pin!(stream);
    let mut items = Vec::new();
    while let Some(f) = stream.next().await {
        let f = f.map_err(|e| command_error(&e))?;
        let (Some(uid), Some(body)) = (f.uid, f.body()) else { continue };
        let seen = f.flags().any(|fl| matches!(fl, Flag::Seen));
        let answered = f.flags().any(|fl| matches!(fl, Flag::Answered));
        let attach = f.bodystructure().is_some_and(has_file);
        items.push(Raw { uid, seen, answered, attach, bytes: body.to_vec() });
    }
    Ok(items)
}

async fn has_capability(s: &mut Conn, name: &str) -> Result<bool, MailError> {
    Ok(s.capabilities().await.map_err(|e| command_error(&e))?.has_str(name))
}

/// Takes `\Deleted` messages `uid` out of the selected folder (UIDPLUS: only that one).
async fn expunge_uid(s: &mut Conn, uid: u32) -> Result<(), MailError> {
    if !has_capability(s, "UIDPLUS").await? {
        return Err(MailError::Failed);
    }
    finish(s.uid_store(uid.to_string(), "+FLAGS (\\Deleted)").await.map_err(|e| command_error(&e))?).await?;
    finish(s.uid_expunge(uid.to_string()).await.map_err(|e| command_error(&e))?).await
}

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
        bounded(async {
            let mut s = open(c).await?;
            let f = list_folders(&mut s).await?;
            let _ = s.logout().await;
            Ok(f)
        })
        .await
    }

    async fn page(&self, c: &Creds, folder: &str, page: u32, criteria: Option<&str>) -> Result<RawPage, MailError> {
        bounded(async {
            let mut s = open(c).await?;
            let exists = s.examine(folder).await.map_err(|e| command_error(&e))?.exists;
            let skip = page.saturating_mul(PAGE_SIZE);
            let query = format!("(UID FLAGS BODYSTRUCTURE BODY.PEEK[]<0.{SNIPPET_FETCH_BYTES}>)");
            let mut total = exists;
            let mut items = Vec::new();
            // The set to fetch: a range of sequence numbers for the plain folder, uids for a search.
            let set = if let Some(crit) = criteria {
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
            let _ = s.logout().await;
            Ok(RawPage { total, items })
        })
        .await
    }

    async fn fetch(&self, c: &Creds, folder: &str, uid: u32, mark_seen: bool) -> Result<Raw, MailError> {
        bounded(async {
            let mut s = open(c).await?;
            s.select(folder).await.map_err(|e| command_error(&e))?;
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
            let _ = s.logout().await;
            Ok(Raw { seen: mark_seen || raw.seen, ..raw })
        })
        .await
    }

    async fn counts(&self, c: &Creds) -> Result<Vec<FolderStatus>, MailError> {
        bounded(async {
            let mut s = open(c).await?;
            let mut rows = Vec::new();
            for f in list_folders(&mut s).await? {
                let r = match s.status(&f.name, "(MESSAGES UNSEEN)").await {
                    Ok(st) => Ok((st.exists, st.unseen.unwrap_or(0))),
                    Err(e) => Err(command_error(&e)),
                };
                rows.push((f.name, r));
            }
            let _ = s.logout().await;
            Ok(rows)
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
