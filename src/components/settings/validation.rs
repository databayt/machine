//! The checks on what the page sends, and the department rules against a profile.

use super::{POOL_KINDS, SERVER_MINUTES, ServerSettings, Settings, SettingsError};
use crate::profile::MachineProfile;

impl Settings {
    /// Trims the name and checks every field.
    ///
    /// # Errors
    /// When the name is too long or has control characters, or the department or login is unsafe.
    pub fn validated(mut self) -> Result<Self, SettingsError> {
        self.person = self.person.trim().to_owned();
        if self.person.chars().count() > 80 || self.person.chars().any(char::is_control) {
            return Err(SettingsError::BadPerson);
        }
        if !self.department.is_empty() && !crate::pack::valid_name(&self.department) {
            return Err(SettingsError::BadDepartment);
        }
        if self
            .repo_by_department
            .iter()
            // An empty repo is a saved "all repos".
            .any(|(d, r)| {
                !crate::pack::valid_name(d) || (!r.is_empty() && !crate::pack::valid_name(r))
            })
        {
            return Err(SettingsError::BadRepo);
        }
        self.login = self.login.trim().to_owned();
        if !self.login.is_empty() && !crate::profile::valid_login(&self.login) {
            return Err(SettingsError::BadLogin);
        }
        if self
            .share
            .kinds
            .iter()
            .any(|k| !POOL_KINDS.contains(&k.as_str()))
            || !(1..=1440).contains(&self.share.idle_minutes)
        {
            return Err(SettingsError::BadShare);
        }
        self.share.kinds.sort();
        self.share.kinds.dedup();
        // A time from the page that is not one of the four is not an error: it reads as the default.
        if !SERVER_MINUTES.contains(&self.server.minutes) {
            self.server.minutes = ServerSettings::default().minutes;
        }
        Ok(self)
    }
}

impl Settings {
    /// Refuses a department the profile does not authorize (empty is the default and always fine).
    ///
    /// # Errors
    /// [`SettingsError::Unauthorized`] when the department is not in the profile's list.
    pub fn authorized_for(&self, profile: &MachineProfile) -> Result<(), SettingsError> {
        if self.department.is_empty()
            || profile
                .departments
                .iter()
                .any(|d| d.name == self.department)
        {
            Ok(())
        } else {
            Err(SettingsError::Unauthorized)
        }
    }

    /// Picking the registry's own default stores nothing, so a later change of that default
    /// still reaches this machine.
    #[must_use]
    pub fn normalized(mut self, profile: &MachineProfile) -> Self {
        if self.department == profile.department {
            self.department.clear();
        }
        self
    }

    /// These settings with `department` resolved against the profile: what the app acts on.
    #[must_use]
    pub fn effective(mut self, profile: &MachineProfile) -> Self {
        self.department = crate::profile::effective_department(profile, &self.department);
        self
    }
}
