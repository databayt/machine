//! The transition table of formula ids (databayt/kun#439): kun renamed every formula from
//! `departments/<dept>/formulas/<id>.md` to `departments/<dept>/<sub>/<word>.md`. The app reads either
//! layout of the kun checkout, so an id that came from kun data is compared through [`same`], and one the
//! app writes down itself is the new id. The table is `renames.json` (old id to new id), embedded.

use std::{collections::HashMap, sync::LazyLock};

static TABLE: LazyLock<HashMap<String, String>> = LazyLock::new(|| {
    serde_json::from_str::<HashMap<String, String>>(include_str!("renames.json"))
        .unwrap_or_default()
        .into_iter()
        .filter(|(old, _)| !old.starts_with('$'))
        .collect()
});

/// The new id of a formula: an old id maps to its new one, any other id (new, or unknown) comes back unchanged.
#[must_use]
pub fn canonical(id: &str) -> String {
    TABLE.get(id).map_or_else(|| id.to_owned(), Clone::clone)
}

/// Whether two ids name one formula, whichever layout each came from.
#[must_use]
pub fn same(a: &str, b: &str) -> bool {
    a == b || canonical(a) == canonical(b)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn canonical_maps_old_and_keeps_new_and_unknown() {
        assert_eq!(canonical("sales.quote.school"), "sales.deals.quote");
        assert_eq!(canonical("video.stage.brief"), "video.script.brief");
        assert_eq!(canonical("video.order.blender"), "video.edit.blender-order");
        assert_eq!(canonical("ceo.week.allocate"), "ceo.allocate");
        assert_eq!(canonical("video.script.brief"), "video.script.brief");
        assert_eq!(canonical("nope.x.y"), "nope.x.y");
    }

    #[test]
    fn same_across_layouts() {
        assert!(same("video.spec.stage", "video.production.spec"));
        assert!(same("video.production.spec", "video.spec.stage"));
        assert!(same("sales.deals.quote", "sales.deals.quote"));
        assert!(!same("video.stage.brief", "video.stage.research"));
    }
}
