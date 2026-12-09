//! A brand's on-screen kit, read from what `brand_in` returns: identity, logo, fonts by role, palette, voice. Moved from the
//! page (`pure.ts`'s `parseBrand` and `fontName`); `films.fixture.json` holds what the page answered for each case. The kit's
//! keys come in sorted order, as they always did through the app's JSON reader.

use std::sync::LazyLock;

use regex::Regex;
use serde::Serialize;
use serde_json::Value;
use ts_rs::TS;

#[allow(clippy::unwrap_used)] // fixed patterns
static FONT_EXT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\.(ttf|otf|woff2?)$").unwrap());

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "production/types.ts")]
pub struct BrandFont {
    pub role: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "production/types.ts")]
pub struct BrandColor {
    pub name: String,
    pub hex: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, TS)]
#[ts(export, export_to = "production/types.ts")]
pub struct Brand {
    pub identity: String,
    pub logo: Option<String>,
    pub fonts: Vec<BrandFont>,
    pub palette: Vec<BrandColor>,
    pub voice: Option<String>,
}

fn text(v: &Value) -> Option<&str> {
    v.as_str().filter(|s| !s.trim().is_empty())
}

/// `thmanyah-serif-display-900.ttf` is `Thmanyah Serif Display 900`; a plain name stays.
#[must_use]
pub fn font_name(file: &str) -> String {
    let base = FONT_EXT.replace(file, "");
    if base == file && !file.contains(['-', '_']) {
        return file.to_owned();
    }
    base.split(['-', '_'])
        .filter(|w| !w.is_empty())
        .map(|w| {
            if w.chars().all(|c| c.is_ascii_digit()) {
                return w.to_owned();
            }
            let mut cs = w.chars();
            cs.next().map(|f| f.to_uppercase().chain(cs).collect()).unwrap_or_default()
        })
        .collect::<Vec<String>>()
        .join(" ")
}

/// The brand kit `production_brand` reads. Nothing when it has no identity.
#[must_use]
pub fn parse_brand(raw: &Value) -> Option<Brand> {
    let identity = text(raw.get("identity")?)?.to_owned();
    let fonts = raw.get("fonts").and_then(Value::as_object).into_iter().flatten().filter_map(|(role, v)| Some(BrandFont { role: role.clone(), name: font_name(text(v)?) })).collect();
    let palette = raw
        .get("palette")
        .and_then(Value::as_object)
        .into_iter()
        .flatten()
        .filter_map(|(name, v)| text(v).filter(|h| h.starts_with('#')).map(|h| BrandColor { name: name.clone(), hex: h.to_owned() }))
        .collect();
    Some(Brand { identity, logo: raw.get("logoData").and_then(text).map(str::to_owned), fonts, palette, voice: raw.get("voice").and_then(text).map(str::to_owned) })
}

#[cfg(test)]
#[path = "brand_test.rs"]
mod tests;
