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
    model::{Creds, FolderRole, IMAP_HOST, IMAP_PORT, MailError, MailFolder, TIMEOUT_SECS},
    parse::{folders_of, pick_role},
    wire::Raw,
};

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
pub(super) async fn list_folders(s: &mut Conn) -> Result<Vec<MailFolder>, MailError> {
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
pub(super) async fn role_name(s: &mut Conn, role: FolderRole) -> Result<String, MailError> {
    if role == FolderRole::Inbox {
        return Ok("INBOX".to_owned());
    }
    pick_role(&list_folders(s).await?, role).ok_or(MailError::Failed)
}

/// Drains a `STORE`/`FETCH` stream, failing on a server error.
pub(super) async fn finish<S, T>(stream: S) -> Result<(), MailError>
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
pub(super) async fn gather<S>(stream: S) -> Result<Vec<Raw>, MailError>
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

pub(super) async fn has_capability(s: &mut Conn, name: &str) -> Result<bool, MailError> {
    Ok(s.capabilities().await.map_err(|e| command_error(&e))?.has_str(name))
}

/// Takes `\Deleted` messages `uid` out of the selected folder (UIDPLUS: only that one).
pub(super) async fn expunge_uid(s: &mut Conn, uid: u32) -> Result<(), MailError> {
    if !has_capability(s, "UIDPLUS").await? {
        return Err(MailError::Failed);
    }
    finish(s.uid_store(uid.to_string(), "+FLAGS (\\Deleted)").await.map_err(|e| command_error(&e))?).await?;
    finish(s.uid_expunge(uid.to_string()).await.map_err(|e| command_error(&e))?).await
}
