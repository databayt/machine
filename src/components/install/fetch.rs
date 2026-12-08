use super::{
    config::{FETCH_TIMEOUT, MAX_FILE_BYTES},
    plan::Fetch,
};

pub(super) async fn fetch_all(plan: &[Fetch]) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(FETCH_TIMEOUT)
        .user_agent("kun-machine-install")
        .build()
        .map_err(|_| "Could not start the network client.".to_owned())?;
    for item in plan {
        match fetch_one(&client, item).await {
            Ok(()) => {}
            Err(why) if item.required => return Err(format!("Could not download {}: {why}", item.url)),
            Err(why) => tracing::debug!("optional install file {} skipped: {why}", item.url),
        }
    }
    Ok(())
}
async fn fetch_one(client: &reqwest::Client, item: &Fetch) -> Result<(), String> {
    let resp = client.get(&item.url).send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status().as_u16()));
    }
    let bytes = resp.bytes().await.map_err(|e| e.to_string())?;
    if bytes.is_empty() || bytes.len() > MAX_FILE_BYTES {
        return Err("empty or too large".to_owned());
    }
    let parent = item.dest.parent().ok_or("no folder")?;
    tokio::fs::create_dir_all(parent).await.map_err(|e| e.to_string())?;
    let tmp = item.dest.with_extension("part");
    tokio::fs::write(&tmp, &bytes).await.map_err(|e| e.to_string())?;
    tokio::fs::rename(&tmp, &item.dest).await.map_err(|e| e.to_string())
}
