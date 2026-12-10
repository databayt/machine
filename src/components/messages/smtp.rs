//! The real SMTP wire: implicit TLS on 465, rustls with the OS trust store, one send per call.

use std::time::Duration;

use lettre::{
    AsyncSmtpTransport, AsyncTransport as _, Message, Tokio1Executor, transport::smtp::authentication::Credentials,
};

use super::{
    model::{Creds, MailError, SMTP_HOST, SMTP_PORT, TIMEOUT_SECS},
    service::Smtp,
};

pub struct RealSmtp;

/// 535 and its kin are a wrong sending password; a reply from the server is a refusal; the rest is the wire.
fn classify(e: &lettre::transport::smtp::Error) -> MailError {
    match e.status().map(|c| c.to_string()).as_deref() {
        Some("530" | "534" | "535") => MailError::SendPassword,
        _ if e.is_permanent() || e.is_transient() || e.is_response() => MailError::Rejected,
        _ => MailError::Unreachable,
    }
}

impl Smtp for RealSmtp {
    async fn send(&self, c: &Creds, message: Message) -> Result<(), MailError> {
        let transport = AsyncSmtpTransport::<Tokio1Executor>::relay(SMTP_HOST)
            .map_err(|_| MailError::Unreachable)?
            .port(SMTP_PORT)
            .credentials(Credentials::new(c.address.clone(), c.password.clone()))
            .timeout(Some(Duration::from_secs(TIMEOUT_SECS)))
            .build();
        tokio::time::timeout(Duration::from_secs(TIMEOUT_SECS * 2), transport.send(message))
            .await
            .map_err(|_| MailError::Unreachable)?
            .map(|_| ())
            .map_err(|e| classify(&e))
    }
}
