use mailcraft_dav::{
    answer::{Entry, Multistatus},
    request::{Endpoint, Kind, Stamp, escape},
};
use mailcraft_model::Event;
use mailcraft_time::{DateTime, Timestamp};

use crate::profile::SecretStore;

use super::{
    ics::{self, Home},
    model::{
        Answer, CalError, CalEvent, CalInfo, Draft, MAX_WINDOW_DAYS, valid_uid,
    },
    service::{creds, endpoint, home_of, ok, req_of},
    wire::{Req, Resp, Wire},
};

/// One session: the endpoint, the mailbox and the wire.
pub(super) struct Session<'w, W: Wire> {
    wire: &'w W,
    ep: Endpoint,
    me: String,
}

impl<'w, W: Wire> Session<'w, W> {
    pub(super) fn open(store: &impl SecretStore, wire: &'w W, address: &str) -> Result<Self, CalError> {
        let c = creds(store, address)?;
        Ok(Self { wire, ep: endpoint(&c)?, me: c.address })
    }

    async fn call(&self, req: Result<Req, CalError>) -> Result<Resp, CalError> {
        ok(self.wire.send(&req?).await?)
    }

    /// `href` (any form the server uses) is a place under this mailbox's own calendars.
    fn inside_home(&self, href: &str) -> Result<String, CalError> {
        let url = self.ep.resolve(href).map_err(|_| CalError::Invalid)?;
        let home = self.ep.resolve(&home_of(&self.me)).map_err(|_| CalError::Invalid)?;
        let (path, root) = (self.ep.origin().path(&url), self.ep.origin().path(&home));
        match (path, root) {
            (Ok(p), Ok(r)) if p.starts_with(&r) => Ok(url),
            _ => Err(CalError::Invalid),
        }
    }

    pub(super) async fn calendars(&self) -> Result<Vec<CalInfo>, CalError> {
        let home = self.ep.resolve(&home_of(&self.me)).map_err(|_| CalError::Invalid)?;
        let r = self.call(req_of(self.ep.propfind_collections(&home))).await?;
        let ms = Multistatus::parse(&r.body, self.ep.origin(), &home).map_err(|_| CalError::Failed)?;
        Ok(ms.members().filter(|e| e.holds_events()).map(info_of).collect())
    }

    /// A resource's text and `ETag`.
    async fn fetch(&self, href: &str) -> Result<(String, Option<String>), CalError> {
        let url = self.inside_home(href)?;
        let r = self.call(req_of(self.ep.get(&url))).await?;
        Ok((String::from_utf8_lossy(&r.body).into_owned(), r.etag))
    }

    /// The `ETag` the server now holds for `url` (a PUT may not say).
    async fn etag_of(&self, url: &str, put: &Resp) -> Option<String> {
        if put.etag.is_some() {
            return put.etag.clone();
        }
        self.fetch(url).await.ok().and_then(|(_, e)| e)
    }

    pub(super) async fn events(&self, from: Timestamp, to: Timestamp) -> Result<Vec<CalEvent>, CalError> {
        if to <= from || to - from > MAX_WINDOW_DAYS * 86_400 {
            return Err(CalError::Invalid);
        }
        let (start, end) = (stamp(from)?, stamp(to)?);
        let mut out: Vec<CalEvent> = Vec::new();
        for cal in self.calendars().await? {
            let listing = self.call(req_of(self.ep.calendar_query(&cal.href, &start, &end))).await?;
            let ms = Multistatus::parse(&listing.body, self.ep.origin(), &cal.href).map_err(|_| CalError::Failed)?;
            let hrefs: Vec<String> = ms.members().map(|e| e.href.clone()).collect();
            for batch in hrefs.chunks(100) {
                let refs: Vec<&str> = batch.iter().map(String::as_str).collect();
                let r = self.call(req_of(self.ep.multiget(Kind::Calendar, &cal.href, &refs))).await?;
                let got = Multistatus::parse(&r.body, self.ep.origin(), &cal.href).map_err(|_| CalError::Failed)?;
                for e in got.members() {
                    let Some(data) = e.data.as_deref() else { continue };
                    let parsed = ics::parse(data, 500);
                    let h = Home { calendar: &cal.href, href: &e.href, etag: e.etag.as_deref(), me: &self.me, complex: parsed.events.len() > 1 };
                    out.extend(ics::expand(&parsed.events, &h, from, to));
                }
            }
        }
        out.sort_by(|a, b| a.start.cmp(&b.start).then_with(|| a.title.cmp(&b.title)));
        Ok(out)
    }

    pub(super) async fn event(&self, href: &str) -> Result<CalEvent, CalError> {
        let (text, etag) = self.fetch(href).await?;
        let parsed = ics::parse(&text, 500);
        let first = parsed.events.iter().find(|e| !e.uid.contains('#')).or(parsed.events.first()).ok_or(CalError::NotFound)?;
        let url = self.inside_home(href)?;
        let calendar = parent(&url);
        let h = Home { calendar: &calendar, href: &url, etag: etag.as_deref(), me: &self.me, complex: parsed.events.len() > 1 };
        Ok(ics::to_event(first, &h))
    }

    pub(super) async fn create(&self, calendar: &str, draft: &Draft) -> Result<CalEvent, CalError> {
        let collection = self.inside_home(calendar)?;
        let uid = match draft.uid.as_deref() {
            Some(u) if valid_uid(u) => u.to_owned(),
            Some(_) => return Err(CalError::Invalid),
            None => ics::new_uid(&self.me),
        };
        let e = ics::build(draft, &self.me, &uid, None)?;
        let name = uid.split('@').next().unwrap_or("event").to_owned();
        self.put_new(&collection, &name, &e).await
    }

    async fn put_new(&self, collection: &str, name: &str, e: &Event) -> Result<CalEvent, CalError> {
        let body = ics::write(e, mailcraft_time::now());
        let (url, req) = self.ep.put_create(Kind::Calendar, collection, name, &body).map_err(|_| CalError::Invalid)?;
        let r = self.call(Ok(Req::of(&req))).await?;
        let etag = self.etag_of(&url, &r).await;
        let h = Home { calendar: collection, href: &url, etag: etag.as_deref(), me: &self.me, complex: false };
        Ok(ics::to_event(e, &h))
    }

    pub(super) async fn update(&self, href: &str, etag: &str, draft: &Draft) -> Result<CalEvent, CalError> {
        let (text, _) = self.fetch(href).await?;
        let parsed = ics::parse(&text, 500);
        let [existing] = parsed.events.as_slice() else {
            return Err(if parsed.events.is_empty() { CalError::NotFound } else { CalError::Unsupported });
        };
        let e = ics::build(draft, &self.me, &existing.uid, Some(existing))?;
        let url = self.inside_home(href)?;
        let collection = parent(&url);
        let body = ics::write(&e, mailcraft_time::now());
        let req = self.ep.put_change(Kind::Calendar, &collection, &url, etag, &body).map_err(|_| CalError::Invalid)?;
        let r = self.call(Ok(Req::of(&req))).await?;
        let new_etag = self.etag_of(&url, &r).await;
        let h = Home { calendar: &collection, href: &url, etag: new_etag.as_deref(), me: &self.me, complex: false };
        Ok(ics::to_event(&e, &h))
    }

    pub(super) async fn delete(&self, href: &str, etag: &str) -> Result<(), CalError> {
        let url = self.inside_home(href)?;
        let collection = parent(&url);
        let req = self.ep.delete(&collection, &url, etag).map_err(|_| CalError::Invalid)?;
        match self.call(Ok(Req::of(&req))).await {
            Ok(_) | Err(CalError::NotFound) => Ok(()),
            Err(e) => Err(e),
        }
    }

    /// The resource that holds `uid`, searched in every calendar.
    async fn find(&self, calendars: &[CalInfo], uid: &str) -> Result<Option<(CalInfo, Entry)>, CalError> {
        for cal in calendars {
            let url = self.ep.resolve(&cal.href).map_err(|_| CalError::Invalid)?;
            let body = format!(
                "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<c:calendar-query xmlns:d=\"DAV:\" xmlns:c=\"urn:ietf:params:xml:ns:caldav\">\
                 <d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name=\"VCALENDAR\"><c:comp-filter name=\"VEVENT\">\
                 <c:prop-filter name=\"UID\"><c:text-match collation=\"i;octet\">{}</c:text-match></c:prop-filter>\
                 </c:comp-filter></c:comp-filter></c:filter></c:calendar-query>",
                escape(uid)
            );
            let auth = self.auth()?;
            let req = Req {
                method: "REPORT".into(),
                url: url.clone(),
                headers: vec![
                    ("Content-Type".into(), "application/xml; charset=utf-8".into()),
                    ("Depth".into(), "1".into()),
                    ("Authorization".into(), auth),
                ],
                body: body.into_bytes(),
            };
            let r = self.call(Ok(req)).await?;
            let ms = Multistatus::parse(&r.body, self.ep.origin(), &url).map_err(|_| CalError::Failed)?;
            // The server's text-match is a substring match: keep only the resource whose own UID is `uid`.
            let exact = |e: &&Entry| {
                e.etag.is_some() && e.data.as_deref().is_some_and(|d| ics::parse(d, 500).events.iter().any(|ev| ev.uid == uid))
            };
            if let Some(e) = ms.members().find(exact) {
                return Ok(Some((cal.clone(), e.clone())));
            }
        }
        Ok(None)
    }

    fn auth(&self) -> Result<String, CalError> {
        // The endpoint holds the credential privately; ask it for a request and copy the header.
        let probe = self.ep.options(&home_of(&self.me)).map_err(|_| CalError::Invalid)?;
        probe.field("Authorization").map(str::to_owned).ok_or(CalError::NotConnected)
    }

    pub(super) async fn rsvp(&self, uid: &str, answer: Answer, ics_text: Option<&str>) -> Result<CalEvent, CalError> {
        if uid.trim().is_empty() || uid.len() > 300 {
            return Err(CalError::Invalid);
        }
        let calendars = self.calendars().await?;
        if let Some((cal, entry)) = self.find(&calendars, uid).await? {
            let data = entry.data.as_deref().unwrap_or_default();
            let text = ics::set_answer(data, &self.me, answer).ok_or(CalError::Invalid)?;
            let etag = entry.etag.as_deref().ok_or(CalError::Failed)?;
            let req = self.ep.put_change(Kind::Calendar, &cal.href, &entry.href, etag, &text).map_err(|_| CalError::Invalid)?;
            let r = self.call(Ok(Req::of(&req))).await?;
            let new_etag = self.etag_of(&entry.href, &r).await;
            let parsed = ics::parse(&text, 500);
            let first = parsed.events.first().ok_or(CalError::Failed)?;
            let h = Home { calendar: &cal.href, href: &entry.href, etag: new_etag.as_deref(), me: &self.me, complex: parsed.events.len() > 1 };
            return Ok(ics::to_event(first, &h));
        }
        // Not in any calendar (an invitation from outside the server): file our answered copy.
        let source = ics_text.ok_or(CalError::NotFound)?;
        let text = ics::set_answer(source, &self.me, answer).ok_or(CalError::Invalid)?;
        let parsed = ics::parse(&text, 500);
        let first = parsed.events.first().ok_or(CalError::Invalid)?;
        if first.uid != uid {
            return Err(CalError::Invalid);
        }
        let target = calendars.iter().find(|c| !c.read_only).ok_or(CalError::Forbidden)?;
        let collection = self.inside_home(&target.href)?;
        let name = ics::new_uid(uid).split('@').next().unwrap_or("invite").to_owned();
        let (url, req) = self.ep.put_create(Kind::Calendar, &collection, &name, &text).map_err(|_| CalError::Invalid)?;
        let r = self.call(Ok(Req::of(&req))).await?;
        let etag = self.etag_of(&url, &r).await;
        let h = Home { calendar: &collection, href: &url, etag: etag.as_deref(), me: &self.me, complex: parsed.events.len() > 1 };
        Ok(ics::to_event(first, &h))
    }
}

/// The collection a resource's address sits in.
fn parent(url: &str) -> String {
    url.rsplit_once('/').map_or_else(|| url.to_owned(), |(p, _)| p.to_owned())
}

fn info_of(e: &Entry) -> CalInfo {
    let name = e
        .display_name
        .clone()
        .filter(|n| !n.trim().is_empty())
        .unwrap_or_else(|| e.href.trim_end_matches('/').rsplit('/').next().unwrap_or("").to_owned());
    CalInfo {
        href: e.href.clone(),
        name,
        color: e.color.map(|[r, g, b]| format!("#{r:02X}{g:02X}{b:02X}")),
        read_only: e.read_only.unwrap_or(false),
    }
}

/// `YYYYMMDDTHHMMSSZ` for a time-range.
fn stamp(ts: Timestamp) -> Result<Stamp, CalError> {
    let w = DateTime::from_timestamp(ts, 0);
    let text = format!("{:04}{:02}{:02}T{:02}{:02}{:02}Z", w.date.year, w.date.month, w.date.day, w.hour, w.minute, w.second);
    Stamp::parse(&text).map_err(|_| CalError::Invalid)
}
