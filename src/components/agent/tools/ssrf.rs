//! The guard in front of `web_fetch`: only public web addresses may be fetched.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};

use url::{Host, Url};

fn public_v4(ip: Ipv4Addr) -> bool {
    let o = ip.octets();
    !(ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_unspecified()
        || ip.is_broadcast()
        || ip.is_multicast()
        || ip.is_documentation()
        || o[0] == 0
        || (o[0] == 100 && (64..128).contains(&o[1]))
        || (o[0] == 192 && o[1] == 0 && o[2] == 0)
        || (o[0] == 198 && (18..20).contains(&o[1]))
        || o[0] >= 240)
}

fn public_v6(ip: Ipv6Addr) -> bool {
    if let Some(v4) = ip.to_ipv4_mapped() {
        return public_v4(v4);
    }
    let s = ip.segments();
    !(ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() || (s[0] & 0xfe00) == 0xfc00 || (s[0] & 0xffc0) == 0xfe80)
}

/// A public internet address: not this machine, not the local network, not a metadata or link-local range.
#[must_use]
pub fn is_public(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => public_v4(v4),
        IpAddr::V6(v6) => public_v6(v6),
    }
}

/// Only http and https.
///
/// # Errors
/// Words for the model when the scheme is something else.
pub fn check_scheme(url: &Url) -> Result<(), String> {
    match url.scheme() {
        "http" | "https" => Ok(()),
        other => Err(format!("Only http and https addresses can be fetched, not `{other}`.")),
    }
}

fn blocked(what: &str) -> String {
    format!("{what} is not a public web address, so it will not be fetched.")
}

/// The addresses to connect to for `url`: every one of them must be public (`allow_private` lets this machine's own loopback through, for tests; nothing else).
///
/// # Errors
/// Words for the model when the host is private, local, or does not resolve.
pub async fn resolve_public(url: &Url, allow_private: bool) -> Result<Vec<SocketAddr>, String> {
    let port = url.port_or_known_default().unwrap_or(80);
    let addrs: Vec<SocketAddr> = match url.host() {
        None => return Err("The address has no host.".into()),
        Some(Host::Ipv4(ip)) => vec![SocketAddr::new(IpAddr::V4(ip), port)],
        Some(Host::Ipv6(ip)) => vec![SocketAddr::new(IpAddr::V6(ip), port)],
        Some(Host::Domain(d)) => {
            let lower = d.to_ascii_lowercase();
            let local = lower == "localhost" || [".localhost", ".local", ".internal"].iter().any(|s| lower.ends_with(s));
            if local && !allow_private {
                return Err(blocked(d));
            }
            tokio::net::lookup_host((d, port)).await.map_err(|e| format!("Could not look up {d}: {e}"))?.collect()
        }
    };
    if addrs.is_empty() {
        return Err("The host did not resolve to any address.".into());
    }
    if let Some(bad) = addrs.iter().find(|a| !(is_public(a.ip()) || (allow_private && a.ip().is_loopback()))) {
        return Err(blocked(&bad.ip().to_string()));
    }
    Ok(addrs)
}
