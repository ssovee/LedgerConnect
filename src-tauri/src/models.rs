use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionSettings { pub host: String, pub port: u16, pub timeout_seconds: u64 }
impl Default for ConnectionSettings {
    fn default() -> Self { Self { host: "127.0.0.1".into(), port: 9000, timeout_seconds: 15 } }
}
impl ConnectionSettings { pub fn endpoint(&self) -> String { format!("http://{}:{}/", self.host.trim(), self.port) } }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanyInfo { pub source_guid: String, pub name: String, pub books_from: Option<String>, pub starting_from: Option<String>, pub details: Value }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionResult { pub connected: bool, pub latency_ms: u128, pub companies: Vec<CompanyInfo>, pub message: String }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DataCategory { pub id: String, pub label: String, pub records: Vec<Value>, pub raw_xml: Option<String>, pub error: Option<String> }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TallySnapshot { pub company: CompanyInfo, pub collected_at: String, pub categories: Vec<DataCategory> }

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppPreferences {
    pub auto_connect: bool,
    pub sync_interval_minutes: u32,
    pub selected_company_guid: Option<String>,
    #[serde(default)]
    pub mobile_number: Option<String>,
}

impl Default for AppPreferences {
    fn default() -> Self { Self { auto_connect: true, sync_interval_minutes: 15, selected_company_guid: None, mobile_number: None } }
}
