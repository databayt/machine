//! The real IMAP wire: implicit TLS to Namecheap Private Email through rustls (the OS trust
//! store), one short session per call, every call under a timeout. Nothing is logged.

use std::{sync::Arc, time::Duration};

use async_imap::{Client, Session, error::Error as ImapError, types::Flag};
use futures_util::StreamExt as _;
use rustls_platform_verifier::BuilderVerifierExt as _;
use tokio::{net::TcpStream, time::timeout};
use tokio_rustls::{
    TlsConnector,
    client::TlsStream,
    rustls::{ClientConfig, crypto::aws_lc_rs, pki_types::ServerName},
};

use super::{
    model::{Creds, Folder, IMAP_HOST, IMAP_PORT, MailError, PAGE_SIZE, SNIPPET_FETCH_BYTES, TIMEOUT_SECS},
    parse::pick_sent,
    service::{Imap, Raw, RawPage},
};

pub struct RealImap;

type Conn = Session<TlsStream<TcpStream>>;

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

fn command_error(e: &ImapError) -> MailError {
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

async fn open(c: &Creds) -> Result<Conn, MailError> {
    let tcp = TcpStream::connect((IMAP_HOST, IMAP_PORT)).await.map_err(|_| MailError::Unreachable)?;
    let name = ServerName::try_from(IMAP_HOST).map_err(|_| MailError::Unreachable)?;
    let tls = connector()?.connect(name, tcp).await.map_err(|_| MailError::Unreachable)?;
    let mut client = Client::new(tls);
    // The server speaks first.
    client.read_response().await.map_err(|_| MailError::Unreachable)?.ok_or(MailError::Unreachable)?;
    client.login(&c.address, &c.password).await.map_err(|(e, _)| login_error(&e))
}

async fn bounded<T>(f: impl Future<Output = Result<T, MailError>>) -> Result<T, MailError> {
    timeout(limit(), f).await.unwrap_or(Err(MailError::Unreachable))
}

/// The folder's real name on the server (`Sent` is found by LIST).
async fn folder_name(s: &mut Conn, folder: Folder) -> Result<String, MailError> {
    match folder {
        Folder::Inbox => Ok("INBOX".to_owned()),
        Folder::Sent => {
            let mut names = Vec::new();
            {
                let mut stream = s.list(Some(""), Some("*")).await.map_err(|e| command_error(&e))?;
                while let Some(n) = stream.next().await {
                    let n = n.map_err(|e| command_error(&e))?;
                    let attrs = n.attributes().iter().map(|a| format!("{a:?}")).collect::<Vec<_>>();
                    // imap-proto prints `Extension("\\Sent")` for special-use attributes.
                    let attrs = attrs
                        .into_iter()
                        .map(|a| if a.contains("Sent") { "\\Sent".to_owned() } else { a })
                        .collect();
                    names.push((attrs, n.name().to_owned()));
                }
            }
            pick_sent(&names).ok_or(MailError::Failed)
        }
    }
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

    async fn page(&self, c: &Creds, folder: Folder, page: u32) -> Result<RawPage, MailError> {
        bounded(async {
            let mut s = open(c).await?;
            let name = folder_name(&mut s, folder).await?;
            let exists = s.examine(&name).await.map_err(|e| command_error(&e))?.exists;
            let skip = page.saturating_mul(PAGE_SIZE);
            let mut items = Vec::new();
            if exists > skip {
                let hi = exists - skip;
                let lo = hi.saturating_sub(PAGE_SIZE - 1).max(1);
                let query = format!("(UID FLAGS BODY.PEEK[]<0.{SNIPPET_FETCH_BYTES}>)");
                let mut stream = s.fetch(format!("{lo}:{hi}"), query).await.map_err(|e| command_error(&e))?;
                while let Some(f) = stream.next().await {
                    let f = f.map_err(|e| command_error(&e))?;
                    let (Some(uid), Some(body)) = (f.uid, f.body()) else { continue };
                    let seen = f.flags().any(|fl| matches!(fl, Flag::Seen));
                    items.push(Raw { uid, seen, bytes: body.to_vec() });
                }
                items.sort_by_key(|r| std::cmp::Reverse(r.uid));
            }
            let _ = s.logout().await;
            Ok(RawPage { total: exists, items })
        })
        .await
    }

    async fn fetch(&self, c: &Creds, folder: Folder, uid: u32, mark_seen: bool) -> Result<Raw, MailError> {
        bounded(async {
            let mut s = open(c).await?;
            let name = folder_name(&mut s, folder).await?;
            s.select(&name).await.map_err(|e| command_error(&e))?;
            let found = {
                let mut stream =
                    s.uid_fetch(uid.to_string(), "(UID FLAGS BODY.PEEK[])").await.map_err(|e| command_error(&e))?;
                let mut found = None;
                while let Some(f) = stream.next().await {
                    let f = f.map_err(|e| command_error(&e))?;
                    if let Some(body) = f.body() {
                        let seen = f.flags().any(|fl| matches!(fl, Flag::Seen));
                        found = Some(Raw { uid, seen, bytes: body.to_vec() });
                    }
                }
                found
            };
            let raw = found.ok_or(MailError::Failed)?;
            if mark_seen && !raw.seen {
                let mut st = s.uid_store(uid.to_string(), "+FLAGS (\\Seen)").await.map_err(|e| command_error(&e))?;
                while st.next().await.is_some() {}
            }
            let _ = s.logout().await;
            Ok(Raw { seen: true, ..raw })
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

    async fn file_sent(&self, c: &Creds, raw: &[u8]) -> Result<(), MailError> {
        bounded(async {
            let mut s = open(c).await?;
            let name = folder_name(&mut s, Folder::Sent).await?;
            s.append(&name, Some("(\\Seen)"), None, raw).await.map_err(|e| command_error(&e))?;
            let _ = s.logout().await;
            Ok(())
        })
        .await
    }
}
