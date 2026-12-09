//! `web_fetch` and its address guard.

use std::net::IpAddr;

use serde_json::json;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    sync::watch,
};
use url::Url;

use super::{
    args::text_of,
    ssrf::{check_scheme, is_public, resolve_public},
    web::{WebFetch, fetch},
};
use crate::agent::tool::{Tool, ToolCtx};

fn ip(s: &str) -> IpAddr {
    s.parse().unwrap()
}

#[test]
fn private_and_local_addresses_are_not_public() {
    for bad in ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "255.255.255.255", "224.0.0.1", "::1", "::", "fe80::1", "fc00::1", "fd12::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"] {
        assert!(!is_public(ip(bad)), "{bad} must be refused");
    }
    for good in ["8.8.8.8", "93.184.216.34", "172.32.0.1", "1.1.1.1", "2606:4700:4700::1111"] {
        assert!(is_public(ip(good)), "{good} must be allowed");
    }
}

#[test]
fn only_http_and_https_pass() {
    assert!(check_scheme(&Url::parse("https://example.com").unwrap()).is_ok());
    assert!(check_scheme(&Url::parse("http://example.com").unwrap()).is_ok());
    for bad in ["file:///etc/passwd", "ftp://example.com/x", "data:text/plain,hi", "javascript:alert(1)"] {
        assert!(check_scheme(&Url::parse(bad).unwrap()).is_err(), "{bad}");
    }
}

#[tokio::test]
async fn the_tool_refuses_loopback_private_metadata_and_other_schemes() {
    let c = ToolCtx::new(std::env::temp_dir(), watch::channel(false).1);
    for bad in [
        "http://127.0.0.1:1/",
        "http://localhost/",
        "http://app.localhost:8080/",
        "http://[::1]/",
        "http://192.168.0.1/admin",
        "http://169.254.169.254/latest/meta-data/",
        "http://2130706433/",
        "http://0x7f.0.0.1/",
        "file:///etc/passwd",
        "not a url",
    ] {
        let o = WebFetch.run(&c, json!({"url": bad})).await;
        assert!(o.is_error, "{bad} should be refused, got {}", text_of(&o));
    }
    assert!(WebFetch.read_only());
    assert!(resolve_public(&Url::parse("http://127.0.0.1/").unwrap(), false).await.is_err());
    assert!(resolve_public(&Url::parse("http://127.0.0.1/").unwrap(), true).await.is_ok());
}

/// A one-shot web server on this machine: answers each connection with `reply(request)`.
async fn serve(replies: Vec<String>) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        for reply in replies {
            let Ok((mut s, _)) = listener.accept().await else { return };
            let mut buf = vec![0u8; 4096];
            let _ = s.read(&mut buf).await;
            let _ = s.write_all(reply.as_bytes()).await;
            let _ = s.shutdown().await;
        }
    });
    format!("http://{addr}")
}

fn ok(kind: &str, body: &str) -> String {
    format!("HTTP/1.1 200 OK\r\ncontent-type: {kind}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{body}", body.len())
}

#[tokio::test]
async fn html_becomes_markdown_without_scripts() {
    let html = "<html><head><title>T</title><style>p{}</style></head><body><h1>Hello</h1><p>See <a href=\"/x\">the link</a>.</p><script>alert(1)</script></body></html>";
    let base = serve(vec![ok("text/html; charset=utf-8", html)]).await;
    let md = fetch(&base, true).await.unwrap();
    assert!(md.contains("# Hello") && md.contains("[the link](/x)"), "{md}");
    assert!(!md.contains("alert") && !md.contains("p{}"), "{md}");
}

#[tokio::test]
async fn text_passes_through_and_html_without_a_content_type_is_sniffed() {
    let base = serve(vec![ok("text/plain", "plain words"), ok("", "<!DOCTYPE html><h2>Sniffed</h2>")]).await;
    assert!(fetch(&base, true).await.unwrap().ends_with("plain words"));
    assert!(fetch(&base, true).await.unwrap().contains("## Sniffed"));
}

#[tokio::test]
async fn long_pages_are_cut_and_binary_and_errors_are_refused() {
    let base = serve(vec![ok("text/plain", &"y".repeat(150_000)), ok("image/png", "PNG"), "HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\nconnection: close\r\n\r\n".into()]).await;
    let long = fetch(&base, true).await.unwrap();
    assert!(long.contains("first 100000 characters") && long.chars().filter(|c| *c == 'y').count() == 100_000);
    assert!(fetch(&base, true).await.unwrap_err().contains("not a text page"));
    assert!(fetch(&base, true).await.unwrap_err().contains("404"));
}

#[tokio::test]
async fn a_redirect_onto_a_private_address_is_refused_at_the_hop() {
    let target = "http://169.254.169.254/latest/meta-data/";
    let base = serve(vec![format!("HTTP/1.1 302 Found\r\nlocation: {target}\r\ncontent-length: 0\r\nconnection: close\r\n\r\n")]).await;
    // The first hop (this machine) is let through in test mode; the hop it points to is not.
    let err = fetch(&base, true).await.unwrap_err();
    assert!(err.contains("169.254.169.254") && err.contains("not a public web address"), "{err}");
    // A relative redirect stays on the same host and follows normally.
    let base = serve(vec!["HTTP/1.1 301 Moved\r\nlocation: /next\r\ncontent-length: 0\r\nconnection: close\r\n\r\n".into(), ok("text/plain", "landed")]).await;
    assert!(fetch(&base, true).await.unwrap().ends_with("landed"));
}
