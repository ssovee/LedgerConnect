use anyhow::{anyhow, Result};
use mongodb::{
    bson::{self, doc, DateTime, Document},
    options::IndexOptions,
    Client, Collection, IndexModel,
};
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::models::{DataCategory, MongoConnectionResult, MongoMigrationSummary, TallySnapshot};

fn validate_database_name(name: &str) -> Result<()> {
    if name.is_empty() || name.len() > 63 || !name.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-') {
        return Err(anyhow!("Database name must be 1–63 characters and contain only letters, numbers, underscores, or hyphens."));
    }
    Ok(())
}

async fn create_client(uri: &str) -> Result<Client> {
    let uri = uri.trim();
    if !(uri.starts_with("mongodb://") || uri.starts_with("mongodb+srv://")) {
        return Err(anyhow!("Enter a MongoDB connection string beginning with mongodb:// or mongodb+srv://."));
    }
    Client::with_uri_str(uri).await.map_err(|_| anyhow!("MongoDB could not parse the connection string. Check its format."))
}

async fn ping(client: &Client, database_name: &str) -> Result<()> {
    client.database("admin").run_command(doc! { "ping": 1 }).await
        .map_err(|_| anyhow!("MongoDB did not respond. Check the URL, credentials, network, and Atlas IP access list."))?;
    validate_database_name(database_name)?;
    Ok(())
}

pub async fn test_connection(uri: &str, database_name: &str) -> Result<MongoConnectionResult> {
    validate_database_name(database_name)?;
    let client = create_client(uri).await?;
    ping(&client, database_name).await?;
    Ok(MongoConnectionResult {
        connected: true,
        database_name: database_name.to_owned(),
        message: format!("Connected to MongoDB database {database_name}."),
    })
}

fn value_text(value: Option<&Value>) -> Option<String> {
    match value? {
        Value::String(text) if !text.trim().is_empty() => Some(text.trim().to_owned()),
        Value::Number(number) => Some(number.to_string()),
        Value::Object(object) => object.get("_text").and_then(Value::as_str).map(str::trim).filter(|text| !text.is_empty()).map(str::to_owned),
        _ => None,
    }
}

fn source_key(category: &str, record: &Value) -> (String, Option<String>, Option<String>) {
    let guid = value_text(record.get("GUID")).or_else(|| value_text(record.get("MASTERID")));
    let name = value_text(record.get("NAME"))
        .or_else(|| value_text(record.get("VOUCHERNUMBER")))
        .or_else(|| value_text(record.get("VOUCHERTYPENAME")));
    let date = value_text(record.get("DATE"));
    let key = if let Some(guid) = &guid {
        format!("guid:{guid}")
    } else if let Some(name) = &name {
        format!("name:{}|date:{}|type:{}", name.to_lowercase(), date.as_deref().unwrap_or_default(), value_text(record.get("VOUCHERTYPENAME")).unwrap_or_default().to_lowercase())
    } else {
        let serialized = serde_json::to_vec(record).unwrap_or_default();
        let digest = Sha256::digest(serialized);
        format!("sha256:{}:{}", category, digest.iter().map(|byte| format!("{byte:02x}")).collect::<String>())
    };
    (key, guid, name)
}

fn company_collection_name(company_name: &str) -> String {
    let normalized: String = company_name.trim().chars().take(96)
        .map(|character| if character.is_ascii_alphanumeric() || character == '_' || character == '-' { character } else { '_' })
        .collect();
    let normalized = normalized.trim_matches('_');
    if normalized.is_empty() { "company".to_owned() } else { normalized.to_owned() }
}

async fn ensure_collection_index(collection: &Collection<Document>) -> Result<()> {
    let index = IndexModel::builder()
        .keys(doc! { "companyGuid": 1, "category": 1, "sourceKey": 1 })
        .options(IndexOptions::builder().unique(true).build())
        .build();
    collection.create_index(index).await?;
    Ok(())
}

pub async fn migrate_snapshot(uri: &str, database_name: &str, snapshot: &TallySnapshot) -> Result<MongoMigrationSummary> {
    validate_database_name(database_name)?;
    let client = create_client(uri).await?;
    ping(&client, database_name).await?;
    let database = client.database(database_name);
    let company_guid = if snapshot.company.source_guid.trim().is_empty() { &snapshot.company.name } else { &snapshot.company.source_guid };
    let company_collection = database.collection::<Document>(&company_collection_name(&snapshot.company.name));
    ensure_collection_index(&company_collection).await?;
    let mut summary = MongoMigrationSummary {
        database_name: database_name.to_owned(),
        company_name: snapshot.company.name.clone(),
        collections_written: 0,
        records_inserted: 0,
        records_updated: 0,
        records_skipped: 0,
        last_updated_at: String::new(),
        warnings: Vec::new(),
        completed_at: chrono::Local::now().to_rfc3339(),
    };

    for category in &snapshot.categories {
        if let Some(error) = &category.error {
            summary.records_skipped += category.records.len() as u64;
            summary.warnings.push(format!("{} was skipped: {error}", category.label));
            continue;
        }
        if category.id.is_empty() || !category.id.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'_') {
            summary.records_skipped += category.records.len() as u64;
            summary.warnings.push(format!("{} has an invalid collection name and was skipped.", category.label));
            continue;
        }
        let mut category_had_error = false;
        for record in &category.records {
            let (key, source_guid, name) = source_key(&category.id, record);
            let data = match bson::to_bson(record) {
                Ok(data) => data,
                Err(error) => {
                    summary.records_skipped += 1;
                    summary.warnings.push(format!("A record in {} could not be converted: {error}", category.label));
                    continue;
                }
            };
            let mut replacement = doc! {
                "companyGuid": company_guid,
                "companyName": &snapshot.company.name,
                "category": &category.id,
                "sourceKey": &key,
                "data": data,
                "lastUpdatedAt": DateTime::now(),
            };
            if let Some(guid) = source_guid { replacement.insert("sourceGuid", guid); }
            if let Some(name) = name { replacement.insert("recordName", name); }
            let filter = doc! { "companyGuid": company_guid, "category": &category.id, "sourceKey": &key };
            match company_collection.replace_one(filter, replacement).upsert(true).await {
                Ok(result) if result.upserted_id.is_some() => summary.records_inserted += 1,
                Ok(_) => summary.records_updated += 1,
                Err(_) => {
                    summary.records_skipped += 1;
                    summary.warnings.push(format!("MongoDB could not write a record in {}.", category.label));
                    category_had_error = true;
                    break;
                }
            }
        }
        if !category_had_error { summary.collections_written += 1; }
    }

    let last_updated_at = DateTime::now();
    let last_updated_at_iso = chrono::Local::now().to_rfc3339();
    summary.last_updated_at = last_updated_at_iso.clone();
    summary.completed_at = last_updated_at_iso.clone();
    let mut category_record_counts = Document::new();
    let mut total_records = 0_i64;
    for category in &snapshot.categories {
        let count = category.records.len() as i64;
        category_record_counts.insert(&category.id, count);
        total_records += count;
    }
    let company_summary = doc! {
        "companyGuid": company_guid,
        "companyName": &snapshot.company.name,
        "lastUpdatedAt": last_updated_at,
        "lastUpdatedAtIso": &last_updated_at_iso,
        "totalRecords": total_records,
        "categoryRecordCounts": category_record_counts,
        "collectionsWritten": summary.collections_written as i64,
        "recordsInserted": summary.records_inserted as i64,
        "recordsUpdated": summary.records_updated as i64,
        "recordsSkipped": summary.records_skipped as i64,
    };
    let mut company_metadata = company_summary.clone();
    company_metadata.insert("recordType", "sync_metadata");
    company_collection.update_one(
        doc! { "_id": "_sync_metadata" },
        doc! { "$set": company_metadata, "$setOnInsert": { "_id": "_sync_metadata" } },
    ).upsert(true).await?;
    for collection_name in ["company_data", "sync_status"] {
        database.collection::<Document>(collection_name).update_one(
            doc! { "companyGuid": company_guid },
            doc! { "$set": company_summary.clone(), "$setOnInsert": { "_id": company_guid } },
        ).upsert(true).await?;
    }

    Ok(summary)
}

pub async fn get_last_updated_at(uri: &str, database_name: &str, company_guid: &str) -> Result<Option<String>> {
    validate_database_name(database_name)?;
    let client = create_client(uri).await?;
    ping(&client, database_name).await?;
    let status = client.database(database_name).collection::<Document>("company_data")
        .find_one(doc! { "companyGuid": company_guid }).await?;
    Ok(status.and_then(|document| document.get_str("lastUpdatedAtIso").ok().map(str::to_owned)))
}

pub async fn load_snapshot(uri: &str, database_name: &str, source: &TallySnapshot) -> Result<TallySnapshot> {
    validate_database_name(database_name)?;
    let client = create_client(uri).await?;
    ping(&client, database_name).await?;
    let database = client.database(database_name);
    let company_guid = if source.company.source_guid.trim().is_empty() { &source.company.name } else { &source.company.source_guid };
    let company_collection = database.collection::<Document>(&company_collection_name(&source.company.name));
    let mut categories = Vec::with_capacity(source.categories.len());

    for category in &source.categories {
        if category.error.is_some() {
            categories.push(category.clone());
            continue;
        }

        let mut cursor = company_collection.find(doc! { "companyGuid": company_guid, "category": &category.id }).await?;
        let mut records = Vec::new();
        while cursor.advance().await? {
            let document = cursor.deserialize_current()?;
            if let Some(data) = document.get("data").cloned() {
                match bson::from_bson::<Value>(data) {
                    Ok(value) => records.push(value),
                    Err(error) => return Err(anyhow!("Could not read a stored record from {}: {error}", category.label)),
                }
            }
        }
        categories.push(DataCategory {
            id: category.id.clone(),
            label: category.label.clone(),
            records,
            raw_xml: None,
            error: None,
        });
    }

    Ok(TallySnapshot {
        company: source.company.clone(),
        collected_at: chrono::Local::now().to_rfc3339(),
        categories,
    })
}
