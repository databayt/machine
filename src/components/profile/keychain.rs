use super::config::SERVICE;
#[cfg(target_os = "macos")]
use super::mac_keychain;

/// A value another tool keeps in the OS credential store (macOS Keychain `service` + `account`), read the
/// way [`OsStore`] reads: through `/usr/bin/security`, never printed. `None` off macOS, when missing or
/// unreadable. The owner's CRM key lives there (`databayt-twenty` / `hogwarts`), not in the app's own store.
#[must_use]
pub fn keychain_get(service: &str, account: &str) -> Option<String> {
    #[cfg(target_os = "macos")]
    {
        mac_keychain::get(service, account).ok().flatten()
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = (service, account);
        None
    }
}

/// Where secrets live. The real one is the OS credential store; tests use memory.
pub trait SecretStore {
    /// # Errors
    /// When the store refuses the write.
    fn set(&self, account: &str, value: &str) -> Result<(), String>;
    /// # Errors
    /// When the store cannot be read (a missing entry is `Ok(None)`).
    fn get(&self, account: &str) -> Result<Option<String>, String>;
    /// Forgets an entry (a missing one is fine). Stores that cannot delete blank it, and readers
    /// treat a blank value as absent.
    ///
    /// # Errors
    /// When the store refuses.
    fn delete(&self, account: &str) -> Result<(), String> {
        self.set(account, "")
    }
}

/// macOS Keychain, Windows Credential Manager.
pub struct OsStore;

#[cfg(target_os = "macos")]
impl SecretStore for OsStore {
    fn set(&self, account: &str, value: &str) -> Result<(), String> {
        mac_keychain::set(SERVICE, account, value)
    }

    fn get(&self, account: &str) -> Result<Option<String>, String> {
        mac_keychain::get(SERVICE, account)
    }

    fn delete(&self, account: &str) -> Result<(), String> {
        mac_keychain::delete(SERVICE, account)
    }
}

#[cfg(not(target_os = "macos"))]
impl SecretStore for OsStore {
    fn set(&self, account: &str, value: &str) -> Result<(), String> {
        keyring::Entry::new(SERVICE, account)
            .and_then(|e| e.set_password(value))
            .map_err(|e| e.to_string())
    }

    fn get(&self, account: &str) -> Result<Option<String>, String> {
        match keyring::Entry::new(SERVICE, account).and_then(|e| e.get_password()) {
            Ok(v) => Ok(Some(v)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    fn delete(&self, account: &str) -> Result<(), String> {
        match keyring::Entry::new(SERVICE, account).and_then(|e| e.delete_credential()) {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}
