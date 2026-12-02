use std::{fs, path::PathBuf, time::Instant};

use anyhow::{anyhow, Result};
use keyring::Entry;
use tauri::{AppHandle, Emitter, Manager};

use crate::{models::{AppPreferences, ConnectionResult, ConnectionSettings, DataCategory, TallySnapshot}, tally::{element_for_category, parse_companies, TallyClient}, xml::collection_records};

const DATA_SECTIONS: &[(&str, &str)] = &[
    ("groups", "Groups"), ("ledgers", "Ledgers"), ("stock_groups", "Stock groups"),
    ("stock_categories", "Stock categories"), ("stock_items", "Stock items"), ("units", "Units"),
    ("godowns", "Godowns"), ("cost_categories", "Cost categories"), ("cost_centres", "Cost centres"),
    ("voucher_types", "Voucher types"), ("vouchers", "Vouchers"),
];

fn client(settings: &ConnectionSettings) -> Result<TallyClient> {
    let host = settings.host.trim();
    if host.is_empty() || host.contains('/') || host.contains('@') { return Err(anyhow!("Enter a valid Tally host name or IP address.")); }
    if settings.port == 0 { return Err(anyhow!("Enter a valid Tally port.")); }
    TallyClient::new(settings)
}

fn preferences_path(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_config_dir()?.join("preferences.json"))
}

fn business_token_entry() -> Result<Entry, String> {
    Entry::new("com.livekeeping.liveledgerconnector", "business-auth-token")
        .map_err(|error| format!("Could not access secure session storage: {error}"))
}

#[tauri::command]
pub fn load_business_token() -> Result<Option<String>, String> {
    let entry = business_token_entry()?;
    match entry.get_password() {
        Ok(token) if !token.is_empty() => Ok(Some(token)),
        Ok(_) => Err("The saved login session is empty. Please sign in again.".into()),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(format!("Could not read the saved login session: {error}")),
    }
}

#[tauri::command]
pub fn save_business_token(token: String) -> Result<(), String> {
    if token.trim().is_empty() {
        return Err("Cannot save an empty login session.".into());
    }
    business_token_entry()?
        .set_password(&token)
        .map_err(|error| format!("Could not save the login session securely: {error}"))
}

#[tauri::command]
pub fn clear_business_token() -> Result<(), String> {
    match business_token_entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(format!("Could not clear the saved login session: {error}")),
    }
}

#[tauri::command]
pub fn load_app_preferences(app: AppHandle) -> Result<AppPreferences, String> {
    let path = preferences_path(&app).map_err(|error| error.to_string())?;
    if !path.exists() { return Ok(AppPreferences::default()); }
    let contents = fs::read_to_string(path).map_err(|error| format!("Could not read app preferences: {error}"))?;
    let preferences: AppPreferences = serde_json::from_str(&contents).map_err(|error| format!("Could not parse app preferences: {error}"))?;
    if ![1, 5, 15, 30, 60, 120, 180].contains(&preferences.sync_interval_minutes) {
        return Err("Saved sync interval is invalid. Choose a listed interval in the app.".into());
    }
    Ok(preferences)
}

#[tauri::command]
pub fn save_app_preferences(app: AppHandle, preferences: AppPreferences) -> Result<(), String> {
    if ![1, 5, 15, 30, 60, 120, 180].contains(&preferences.sync_interval_minutes) {
        return Err("Choose a valid data sync interval.".into());
    }
    let path = preferences_path(&app).map_err(|error| error.to_string())?;
    let directory = path.parent().ok_or_else(|| "Could not locate the app settings folder".to_string())?;
    fs::create_dir_all(directory).map_err(|error| format!("Could not create app settings folder: {error}"))?;
    let contents = serde_json::to_vec_pretty(&preferences).map_err(|error| error.to_string())?;
    fs::write(path, contents).map_err(|error| format!("Could not save app preferences: {error}"))
}

#[tauri::command]
pub async fn test_tally_connection(settings: ConnectionSettings) -> Result<ConnectionResult, String> {
    let started = Instant::now();
    let result = async {
        let tally = client(&settings)?;
        let (_, response) = tally.discover_companies().await?;
        let companies = parse_companies(&response)?;
        Ok::<_, anyhow::Error>(companies)
    }.await;
    match result {
        Ok(companies) => {
            let count = companies.len();
            let company_word = if count == 1 { "company" } else { "companies" };
            Ok(ConnectionResult { connected: true, latency_ms: started.elapsed().as_millis(), companies, message: format!("Connected. {count} open {company_word} found.") })
        }
        Err(error) => Err(error.to_string()),
    }
}

async fn collect_tally_data(settings: &ConnectionSettings, selected_company_guid: &str, app: &AppHandle) -> Result<TallySnapshot> {
        let tally = client(&settings)?;
        let (_, response) = tally.discover_companies().await?;
        let companies = parse_companies(&response)?;
        let company = companies.into_iter().find(|item| item.source_guid == selected_company_guid)
            .ok_or_else(|| anyhow!("That company is no longer open in Tally. Connect again and select an open company."))?;
        let mut categories = Vec::with_capacity(DATA_SECTIONS.len() + 1);
        let _ = app.emit("tally-data-progress", serde_json::json!({"current": 1, "total": DATA_SECTIONS.len() + 1, "label": "Company information"}));
        categories.push(DataCategory {
            id: "company_info".into(),
            label: "Company information".into(),
            records: vec![serde_json::json!({
                "sourceGuid": &company.source_guid,
                "name": &company.name,
                "booksFrom": &company.books_from,
                "startingFrom": &company.starting_from,
                "details": &company.details,
            })],
            raw_xml: None,
            error: None,
        });
        for (index, (id, label)) in DATA_SECTIONS.iter().enumerate() {
            let _ = app.emit("tally-data-progress", serde_json::json!({"current": index + 2, "total": DATA_SECTIONS.len() + 1, "label": label}));
            let category = match tally.export_collection(id).await {
                Ok((_, xml)) => match collection_records(&xml, element_for_category(id)) {
                    Ok(records) => DataCategory { id: (*id).into(), label: (*label).into(), records, raw_xml: Some(xml), error: None },
                    Err(error) => DataCategory { id: (*id).into(), label: (*label).into(), records: vec![], raw_xml: Some(xml), error: Some(error.to_string()) },
                },
                Err(error) => DataCategory { id: (*id).into(), label: (*label).into(), records: vec![], raw_xml: None, error: Some(error.to_string()) },
            };
            categories.push(category);
        }
        Ok(TallySnapshot { company, collected_at: chrono::Local::now().to_rfc3339(), categories })
}

#[tauri::command]
pub async fn show_tally_data(settings: ConnectionSettings, selected_company_guid: String, app: AppHandle) -> Result<TallySnapshot, String> {
    collect_tally_data(&settings, &selected_company_guid, &app).await.map_err(|error| error.to_string())
}
