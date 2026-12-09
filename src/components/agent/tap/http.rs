//! A tiny HTTP/1.1 front: just enough to read one request off a loopback socket, forward it with `reqwest` and
//! stream the answer back unchanged. One request per connection (`connection: close`).

use std::{fmt::Write as _, io};

use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpStream,
};

pub struct Req {
    pub method: String,
    /// Path and query, as sent.
    pub target: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

fn find(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

/// Reads one request; `None` when the peer closed before sending one.
///
/// # Errors
/// On a socket failure or a request cut short.
pub async fn read_request(s: &mut TcpStream) -> io::Result<Option<Req>> {
    let mut buf = Vec::new();
    let head_end = loop {
        if let Some(i) = find(&buf, b"\r\n\r\n") {
            break i;
        }
        let mut chunk = [0u8; 8192];
        let n = s.read(&mut chunk).await?;
        if n == 0 {
            return if buf.is_empty() { Ok(None) } else { Err(io::ErrorKind::UnexpectedEof.into()) };
        }
        buf.extend_from_slice(&chunk[..n]);
    };
    let head = String::from_utf8_lossy(&buf[..head_end]).into_owned();
    let mut rest = buf.split_off(head_end + 4);
    let mut lines = head.split("\r\n");
    let mut first = lines.next().unwrap_or_default().split(' ');
    let method = first.next().unwrap_or_default().to_owned();
    let target = first.next().unwrap_or("/").to_owned();
    let headers: Vec<(String, String)> = lines
        .filter_map(|l| l.split_once(':'))
        .map(|(k, v)| (k.trim().to_owned(), v.trim().to_owned()))
        .collect();
    let get = |name: &str| headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str());
    let body = if get("transfer-encoding").is_some_and(|v| v.to_lowercase().contains("chunked")) {
        read_chunked(s, &mut rest).await?
    } else {
        let want: usize = get("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
        while rest.len() < want {
            let mut chunk = [0u8; 8192];
            let n = s.read(&mut chunk).await?;
            if n == 0 {
                return Err(io::ErrorKind::UnexpectedEof.into());
            }
            rest.extend_from_slice(&chunk[..n]);
        }
        rest.truncate(want);
        rest
    };
    Ok(Some(Req { method, target, headers, body }))
}

async fn fill(s: &mut TcpStream, buf: &mut Vec<u8>) -> io::Result<()> {
    let mut chunk = [0u8; 8192];
    let n = s.read(&mut chunk).await?;
    if n == 0 {
        return Err(io::ErrorKind::UnexpectedEof.into());
    }
    buf.extend_from_slice(&chunk[..n]);
    Ok(())
}

async fn read_chunked(s: &mut TcpStream, buf: &mut Vec<u8>) -> io::Result<Vec<u8>> {
    let mut body = Vec::new();
    loop {
        let eol = loop {
            if let Some(i) = find(buf, b"\r\n") {
                break i;
            }
            fill(s, buf).await?;
        };
        let size_line = String::from_utf8_lossy(&buf[..eol]).into_owned();
        let size = usize::from_str_radix(size_line.split(';').next().unwrap_or("0").trim(), 16)
            .map_err(|_| io::Error::from(io::ErrorKind::InvalidData))?;
        buf.drain(..eol + 2);
        while buf.len() < size + 2 {
            fill(s, buf).await?;
        }
        if size == 0 {
            return Ok(body);
        }
        body.extend_from_slice(&buf[..size]);
        buf.drain(..size + 2);
    }
}

/// Writes the status line and headers of a chunked answer.
///
/// # Errors
/// On a socket failure.
pub async fn write_head(s: &mut TcpStream, status: u16, headers: &[(String, String)]) -> io::Result<()> {
    let mut out = format!("HTTP/1.1 {status} X\r\n");
    for (k, v) in headers {
        let l = k.to_lowercase();
        if !matches!(l.as_str(), "content-length" | "transfer-encoding" | "connection" | "content-encoding") {
            let _ = write!(out, "{k}: {v}\r\n");
        }
    }
    out.push_str("transfer-encoding: chunked\r\nconnection: close\r\n\r\n");
    s.write_all(out.as_bytes()).await
}

/// Writes one chunk.
///
/// # Errors
/// On a socket failure.
pub async fn write_chunk(s: &mut TcpStream, data: &[u8]) -> io::Result<()> {
    if data.is_empty() {
        return Ok(());
    }
    s.write_all(format!("{:x}\r\n", data.len()).as_bytes()).await?;
    s.write_all(data).await?;
    s.write_all(b"\r\n").await?;
    s.flush().await
}

/// Ends the chunked body.
///
/// # Errors
/// On a socket failure.
pub async fn write_end(s: &mut TcpStream) -> io::Result<()> {
    s.write_all(b"0\r\n\r\n").await?;
    s.flush().await
}
