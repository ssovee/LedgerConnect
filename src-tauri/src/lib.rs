mod commands;
mod models;
mod mongo;
mod mongo_credentials;
mod tally;
mod xml;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![commands::test_tally_connection, commands::show_tally_data, commands::load_app_preferences, commands::save_app_preferences, commands::has_mongodb_connection, commands::test_mongodb_connection, commands::get_mongodb_last_updated_at, commands::migrate_tally_data_to_mongodb])
        .run(tauri::generate_context!())
        .expect("failed to start Live Ledger Connector");
}
