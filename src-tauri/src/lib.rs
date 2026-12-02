mod commands;
mod models;
mod tally;
mod xml;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![commands::test_tally_connection, commands::show_tally_data, commands::load_app_preferences, commands::save_app_preferences, commands::load_business_token, commands::save_business_token, commands::clear_business_token])
        .run(tauri::generate_context!())
        .expect("failed to start Live Ledger Connector");
}
