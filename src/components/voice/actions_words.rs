//! The commands of the learned-words card in Settings: the pairs the person taught (a correction made to a dictation before
//! sending) that the speech roads use, and a way to remove one for good. No word is logged.

use super::{
    lexicon_load::{cached, machine_dir},
    lexicon_pairs::{LearnedPair, learned, remove},
    types::VoiceError,
};

/// `voice_words_learned` — the taught pairs in use, heard then written, in order.
#[tauri::command]
pub(super) async fn voice_words_learned() -> Vec<LearnedPair> {
    tokio::task::spawn_blocking(|| machine_dir().map(|m| learned(&cached(&m))).unwrap_or_default()).await.unwrap_or_default()
}

/// `voice_words_remove` — removes one pair for good (the nightly learn step cannot bring it back) and answers the list that is left.
#[tauri::command]
pub(super) async fn voice_words_remove(heard: String, written: String) -> Result<Vec<LearnedPair>, VoiceError> {
    tokio::task::spawn_blocking(move || {
        let machine = machine_dir().ok_or(VoiceError::Invalid("no home folder"))?;
        remove(&machine, &heard, &written).map_err(VoiceError::Invalid)?;
        Ok(learned(&cached(&machine)))
    })
    .await
    .map_err(|_| VoiceError::Invalid("could not remove"))?
}
