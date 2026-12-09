//! The app's door: a local socket the proxy connects to, one JSON line each way. Unix: a socket in a 0700
//! folder, 0600. Windows: a named pipe closed to remote clients. Every request carries a token; the executor
//! checks it against the run records the app keeps, so a connection proves nothing by itself.

use std::sync::Arc;

use tokio::io::{AsyncBufReadExt as _, AsyncRead, AsyncReadExt as _, AsyncWrite, AsyncWriteExt as _, BufReader};

use super::{
    config::{MAX_LINE, socket_path},
    exec::Executor,
    protocol::{ErrorCode, Fail, Request, Response},
};

/// Answers requests on one connection, one at a time, until it closes.
pub(super) async fn connection<S: AsyncRead + AsyncWrite + Unpin + Send>(exec: Arc<Executor>, stream: S) {
    let (read, mut write) = tokio::io::split(stream);
    let mut read = BufReader::new(read);
    let limit = u64::try_from(MAX_LINE).unwrap_or(u64::MAX).saturating_add(1);
    loop {
        let mut line = String::new();
        let Ok(n) = (&mut read).take(limit).read_line(&mut line).await else { return };
        if n == 0 {
            return;
        }
        let response = if !line.ends_with('\n') && line.len() >= MAX_LINE {
            Response::failure(Vec::new(), Fail::bad("the call is too large"))
        } else {
            match serde_json::from_str::<Request>(&line) {
                Ok(req) => exec.handle(req).await,
                Err(e) => Response::failure(Vec::new(), Fail::new(ErrorCode::BadArgs, format!("not a call: {e}"))),
            }
        };
        let Ok(mut out) = serde_json::to_string(&response) else { return };
        out.push('\n');
        if write.write_all(out.as_bytes()).await.is_err() || write.flush().await.is_err() {
            return;
        }
    }
}

/// Binds the socket and serves it for as long as the app runs. Quiet when it cannot: computer use is then
/// simply not offered, and the proxy says so.
pub(super) async fn run(exec: Arc<Executor>) {
    let Some(path) = socket_path() else {
        tracing::warn!("computer: no place for the socket");
        return;
    };
    serve(exec, &path).await;
}

#[cfg(unix)]
pub(super) async fn bind(path: &std::path::Path) -> std::io::Result<tokio::net::UnixListener> {
    use std::os::unix::fs::PermissionsExt as _;
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o700))?;
    }
    if path.exists() {
        // A live socket is another Kun's; only a dead one is cleared away.
        if tokio::net::UnixStream::connect(path).await.is_ok() {
            return Err(std::io::Error::new(std::io::ErrorKind::AddrInUse, "another Kun is serving computer use"));
        }
        std::fs::remove_file(path)?;
    }
    let listener = tokio::net::UnixListener::bind(path)?;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
    Ok(listener)
}

#[cfg(unix)]
pub(super) async fn serve(exec: Arc<Executor>, path: &std::path::Path) {
    let listener = match bind(path).await {
        Ok(l) => l,
        Err(e) => {
            tracing::warn!("computer: not serving: {e}");
            return;
        }
    };
    serve_on(exec, listener).await;
}

/// The accept loop, on a listener a test made itself.
#[cfg(unix)]
pub(super) async fn serve_on(exec: Arc<Executor>, listener: tokio::net::UnixListener) {
    loop {
        match listener.accept().await {
            Ok((stream, _)) => {
                tokio::spawn(connection(Arc::clone(&exec), stream));
            }
            Err(_) => tokio::time::sleep(std::time::Duration::from_millis(100)).await,
        }
    }
}

#[cfg(windows)]
pub(super) async fn serve(exec: Arc<Executor>, path: &std::path::Path) {
    use tokio::net::windows::named_pipe::ServerOptions;
    let name = path.as_os_str().to_owned();
    let mut server = match ServerOptions::new().first_pipe_instance(true).reject_remote_clients(true).create(&name) {
        Ok(s) => s,
        Err(e) => {
            tracing::warn!("computer: not serving: {e}");
            return;
        }
    };
    loop {
        if server.connect().await.is_err() {
            return;
        }
        let Ok(next) = ServerOptions::new().reject_remote_clients(true).create(&name) else { return };
        let conn = std::mem::replace(&mut server, next);
        tokio::spawn(connection(Arc::clone(&exec), conn));
    }
}
