//! The live department health: while a window holds a lease, the department's declared check runs every ten minutes (the
//! light's old interval) and `pack-health/<department>://live` carries the light when it changed (see `ttl::live`). One
//! producer per department; the fix is never run from here. The command that owns the check passes it in as `compute`.

use std::{future::Future, time::Duration};

use serde_json::Value;
use tauri::{AppHandle, Runtime};

use super::paths::valid_name;
use crate::ttl::live::{key, live};

const EVERY: Duration = Duration::from_mins(10);
/// 2.5 intervals: one missed renewal is forgiven.
const LEASE: Duration = Duration::from_mins(25);

/// The live name of one department's light, `None` for a name that is not one.
fn name(department: &str) -> Option<String> {
    valid_name(department).then(|| key("pack-health", &[department]))
}

/// Grants or renews the lease on `department` (`on`), or ends it.
pub(super) fn set<R, C, F>(app: &AppHandle<R>, on: bool, department: &str, compute: C)
where
    R: Runtime,
    C: Fn() -> F + Send + 'static,
    F: Future<Output = Option<Value>> + Send + 'static,
{
    let Some(name) = name(department) else { return };
    if !on {
        return live().stop(&name);
    }
    live().watch_app(app, &name, EVERY, LEASE, compute);
}

#[cfg(test)]
mod tests {
    use super::name;

    #[test]
    fn a_department_has_one_name_and_a_bad_one_none() {
        assert_eq!(name("sales").as_deref(), Some("pack-health/sales"));
        assert_eq!(name("a.b").as_deref(), Some("pack-health/a_2e_b"));
        assert_eq!(name(""), None);
        assert_eq!(name("../x"), None);
    }
}
