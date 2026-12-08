pub(super) const SERVICE: &str = "org.databayt.kun.machine";

/// Secrets every profile may store, whatever its `secrets` list says: the keys of the free model
/// routes (Settings → Model). Nothing else is loosened.
pub const BUILTIN_SECRETS: [&str; 3] = ["NVIDIA_NIM_API_KEY", "OPENROUTER_API_KEY", "OMNIROUTE_API_KEY"];
