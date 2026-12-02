use anyhow::{anyhow, Result};
use mongodb::{
    bson::{self, doc, Document},
    Client,
};
use serde_json::Value;

use crate::models::{MongoConnectionResult, MongoMigrationSummary, TallySnapshot};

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

fn tally_text(record: &Value, key: &str) -> Option<String> {
    value_text(record.get(key))
}

fn tally_number(record: &Value, key: &str) -> f64 {
    let Some(value) = tally_text(record, key) else { return 0.0; };
    let upper = value.to_ascii_uppercase();
    let is_credit = upper.contains("CR");
    let numeric = upper.replace("CR", "").replace("DR", "").replace(",", "");
    let parsed = numeric.trim().parse::<f64>().unwrap_or(0.0);
    if is_credit { -parsed.abs() } else { parsed }
}

fn tally_integer(record: &Value, key: &str) -> i64 {
    tally_text(record, key).map(|value| value.chars().take_while(|character| character.is_ascii_digit() || *character == '-').collect::<String>().parse().unwrap_or(0)).unwrap_or(0)
}

fn tally_flag(record: &Value, key: &str) -> bool {
    tally_text(record, key).map(|value| matches!(value.to_ascii_lowercase().as_str(), "yes" | "true" | "1")).unwrap_or(false)
}

fn tally_date(record: &Value, key: &str) -> Value {
    let value = tally_text(record, key).unwrap_or_default();
    if value.len() == 8 && value.bytes().all(|byte| byte.is_ascii_digit()) {
        Value::String(format!("{}-{}-{}", &value[0..4], &value[4..6], &value[6..8]))
    } else if value.is_empty() {
        Value::Null
    } else {
        Value::String(value)
    }
}

fn list_values<'a>(record: &'a Value, keys: &[&str]) -> Vec<&'a Value> {
    keys.iter().find_map(|key| record.get(*key)).map(|value| match value {
        Value::Array(items) => items.iter().collect(),
        Value::Null => Vec::new(),
        item => vec![item],
    }).unwrap_or_default()
}

fn voucher_ledger_entries(record: &Value) -> Vec<Value> {
    list_values(record, &["ALLLEDGERENTRIES.LIST", "LEDGERENTRIES.LIST"]).into_iter().filter_map(|entry| {
        let ledger_name = tally_text(entry, "LEDGERNAME")?;
        let amount = tally_number(entry, "AMOUNT").abs();
        let bills = list_values(entry, &["BILLALLOCATIONS.LIST"]).into_iter().filter_map(|bill| {
            Some(serde_json::json!({"refName": tally_text(bill, "NAME")?, "billType": tally_text(bill, "BILLTYPE").unwrap_or_else(|| "New Ref".into()), "amount": tally_number(bill, "AMOUNT").abs(), "dueDate": tally_text(bill, "BILLCREDITPERIOD")}))
        }).collect::<Vec<_>>();
        Some(serde_json::json!({"ledgerName": ledger_name, "amount": amount, "isDeemedPositive": tally_flag(entry, "ISDEEMEDPOSITIVE"), "billAllocations": bills}))
    }).collect()
}

fn voucher_inventory_entries(record: &Value) -> Vec<Value> {
    list_values(record, &["ALLINVENTORYENTRIES.LIST", "INVENTORYENTRIES.LIST"]).into_iter().filter_map(|entry| {
        let stock_item_name = tally_text(entry, "STOCKITEMNAME")?;
        let billed = tally_text(entry, "BILLEDQTY").unwrap_or_else(|| "1 Nos".into());
        let actual = tally_text(entry, "ACTUALQTY").unwrap_or_else(|| billed.clone());
        let quantity = |value: &str| value.chars().filter(|c| c.is_ascii_digit() || *c == '.' || *c == '-').collect::<String>().parse::<f64>().unwrap_or(0.0);
        let unit = billed.chars().filter(|c| c.is_ascii_alphabetic()).collect::<String>();
        Some(serde_json::json!({"stockItemName": stock_item_name, "billedQty": quantity(&billed), "actualQty": quantity(&actual), "unit": if unit.is_empty() { "Nos" } else { &unit }, "rate": tally_number(entry, "RATE").abs(), "amount": tally_number(entry, "AMOUNT").abs(), "discountAmount": tally_number(entry, "DISCOUNT").abs(), "godownName": tally_text(entry, "GODOWNNAME"), "batchName": tally_text(entry, "BATCHNAME")}))
    }).collect()
}

fn parent_record(record: &Value, category: &str, company_id: &str) -> Value {
    let text = |key: &str| tally_text(record, key).map(Value::String).unwrap_or(Value::Null);
    let number = |key: &str| Value::from(tally_number(record, key));
    let flag = |key: &str| Value::Bool(tally_flag(record, key));
    let guid = tally_text(record, "GUID").or_else(|| tally_text(record, "MASTERID")).unwrap_or_default();
    match category {
        "groups" => serde_json::json!({"id": if guid.is_empty() { format!("grp-{company_id}-{}", tally_text(record, "NAME").unwrap_or_default()) } else { guid.clone() }, "companyId": company_id, "tallyGuid": if guid.is_empty() { tally_text(record, "NAME").unwrap_or_default() } else { guid }, "name": text("NAME"), "parentName": text("PARENT"), "primaryGroup": text("PRIMARYGROUP"), "isRevenue": flag("ISREVENUE"), "isDeemedPositive": flag("ISDEEMEDPOSITIVE"), "alterId": tally_integer(record, "ALTERID")}),
        "ledgers" => serde_json::json!({"id": if guid.is_empty() { format!("led-{company_id}-{}", tally_text(record, "NAME").unwrap_or_default()) } else { guid.clone() }, "companyId": company_id, "tallyGuid": if guid.is_empty() { tally_text(record, "NAME").unwrap_or_default() } else { guid }, "name": text("NAME"), "parentGroup": tally_text(record, "PARENT").unwrap_or_else(|| "Primary".into()), "openingBalance": number("OPENINGBALANCE"), "closingBalance": number("CLOSINGBALANCE"), "isDeemedPositive": tally_text(record, "ISDEEMEDPOSITIVE").map(|_| tally_flag(record, "ISDEEMEDPOSITIVE")).unwrap_or(tally_number(record, "OPENINGBALANCE") >= 0.0), "gstin": text("PARTYGSTIN"), "state": text("STATENAME"), "email": text("EMAIL"), "phone": text("PHONE"), "address": text("ADDRESS"), "creditLimit": number("CREDITLIMIT"), "creditPeriodDays": tally_integer(record, "CREDITPERIOD"), "alterId": tally_integer(record, "ALTERID")}),
        "stock_items" => serde_json::json!({"id": if guid.is_empty() { format!("item-{company_id}-{}", tally_text(record, "NAME").unwrap_or_default()) } else { guid.clone() }, "companyId": company_id, "tallyGuid": if guid.is_empty() { tally_text(record, "NAME").unwrap_or_default() } else { guid }, "name": text("NAME"), "parentGroup": text("PARENT"), "baseUnit": tally_text(record, "BASEUNITS").unwrap_or_else(|| "Nos".into()), "openingBalanceQty": number("OPENINGBALANCE"), "openingBalanceVal": number("OPENINGVALUE"), "closingBalanceQty": number("CLOSINGBALANCE"), "closingBalanceVal": number("CLOSINGVALUE"), "reorderLevel": number("REORDERLEVEL"), "hsnCode": text("HSNCODE"), "gstRate": number("GSTRATE"), "alterId": tally_integer(record, "ALTERID")}),
        "vouchers" => serde_json::json!({"id": if guid.is_empty() { format!("v-{company_id}-{}-{}", tally_text(record, "VOUCHERNUMBER").unwrap_or_default(), tally_text(record, "DATE").unwrap_or_default()) } else { guid.clone() }, "companyId": company_id, "tallyGuid": if guid.is_empty() { tally_text(record, "VOUCHERNUMBER").unwrap_or_default() } else { guid }, "voucherNumber": tally_text(record, "VOUCHERNUMBER").unwrap_or_default(), "voucherType": tally_text(record, "VOUCHERTYPENAME").unwrap_or_else(|| "Journal".into()), "date": tally_date(record, "DATE"), "referenceNo": text("REFERENCE"), "referenceDate": tally_date(record, "REFERENCEDATE"), "partyLedgerName": text("PARTYLEDGERNAME"), "narration": text("NARRATION"), "totalAmount": tally_number(record, "AMOUNT").abs(), "isInvoice": tally_text(record, "ISINVOICE").map(|_| tally_flag(record, "ISINVOICE")).unwrap_or_else(|| matches!(tally_text(record, "VOUCHERTYPENAME").as_deref(), Some("Sales" | "Purchase"))), "isCancelled": flag("ISCANCELLED"), "alterId": tally_integer(record, "ALTERID"), "ledgerEntries": voucher_ledger_entries(record), "inventoryEntries": voucher_inventory_entries(record)}),
        _ => record.clone(),
    }
}

fn parent_entities(snapshot: &TallySnapshot, company_guid: &str) -> (Vec<Value>, Vec<Value>, Vec<Value>, Vec<Value>, i64) {
    let company_id = format!("comp-{company_guid}");
    let records = |id: &str| -> Vec<Value> {
        snapshot.categories.iter().find(|category| category.id == id && category.error.is_none())
            .map(|category| category.records.iter().map(|record| parent_record(record, id, &company_id)).collect())
            .unwrap_or_default()
    };
    let max_alter_id = snapshot.categories.iter().flat_map(|category| &category.records)
        .filter_map(|record| tally_text(record, "ALTERID").and_then(|value| value.parse::<i64>().ok()))
        .max().unwrap_or(0);
    (records("groups"), records("ledgers"), records("stock_items"), records("vouchers"), max_alter_id)
}

async fn upsert_entity(database: &mongodb::Database, collection_name: &str, mut entity: Document, filter: Document) -> Result<bool> {
    let id = entity.get_str("id").unwrap_or_default().to_owned();
    entity.insert("_id", id);
    let result = database.collection::<Document>(collection_name).replace_one(filter, entity).upsert(true).await?;
    Ok(result.upserted_id.is_some())
}

pub async fn migrate_snapshot(uri: &str, database_name: &str, snapshot: &TallySnapshot) -> Result<MongoMigrationSummary> {
    validate_database_name(database_name)?;
    let client = create_client(uri).await?;
    ping(&client, database_name).await?;
    let database = client.database(database_name);
    let company_guid = if snapshot.company.source_guid.trim().is_empty() { &snapshot.company.name } else { &snapshot.company.source_guid };
    let company_id = format!("comp-{company_guid}");
    // Remove batches written by the earlier wrapper format for this company.
    database.collection::<Document>("sync_batches").delete_many(doc! { "companyGuid": company_guid }).await?;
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
    let (groups, ledgers, stock_items, mut vouchers, max_alter_id) = parent_entities(snapshot, company_guid);
    let last_updated_at_iso = chrono::Local::now().to_rfc3339();
    summary.last_updated_at = last_updated_at_iso.clone();
    summary.completed_at = last_updated_at_iso.clone();
    let masters_synced = groups.len() + ledgers.len() + stock_items.len();
    let vouchers_synced = vouchers.len();

    let mut company = doc! { "_id": &company_id, "id": &company_id, "tallyGuid": company_guid, "name": &snapshot.company.name,
        "formalName": &snapshot.company.name, "currency": "INR", "lastSyncAt": &last_updated_at_iso,
        "lastAlterId": max_alter_id, "syncStatus": "SUCCESS", "createdAt": &last_updated_at_iso };
    if let Some(starting_from) = &snapshot.company.starting_from { company.insert("startingFrom", starting_from.clone()); }
    if let Some(books_from) = &snapshot.company.books_from { company.insert("booksFrom", books_from.clone()); }
    database.collection::<Document>("companies").replace_one(doc! {"_id": &company_id}, company).upsert(true).await?;
    summary.collections_written += 1;

    for (collection_name, entities) in [("account_groups", groups), ("ledgers", ledgers), ("stock_items", stock_items)] {
        for value in entities {
            let entity = bson::to_document(&value)?;
            let filter = doc! { "companyId": &company_id, "name": entity.get("name").cloned().unwrap_or(bson::Bson::Null) };
            if upsert_entity(&database, collection_name, entity, filter).await? { summary.records_inserted += 1; }
            else { summary.records_updated += 1; }
        }
        summary.collections_written += 1;
    }

    for value in &mut vouchers {
        let ledger_entries = value.get("ledgerEntries").and_then(Value::as_array).cloned().unwrap_or_default();
        let inventory_entries = value.get("inventoryEntries").and_then(Value::as_array).cloned().unwrap_or_default();
        let voucher_id = value.get("id").and_then(Value::as_str).unwrap_or_default().to_owned();
        let tally_guid = value.get("tallyGuid").and_then(Value::as_str).unwrap_or_default().to_owned();
        let object = value.as_object_mut().ok_or_else(|| anyhow!("A voucher could not be converted."))?;
        object.remove("ledgerEntries");
        object.remove("inventoryEntries");
        let voucher = bson::to_document(value)?;
        let filter = doc! { "companyId": &company_id, "tallyGuid": &tally_guid };
        if upsert_entity(&database, "vouchers", voucher, filter).await? { summary.records_inserted += 1; }
        else { summary.records_updated += 1; }

        let ledger_collection = database.collection::<Document>("voucher_ledger_entries");
        let inventory_collection = database.collection::<Document>("voucher_inventory_entries");
        ledger_collection.delete_many(doc! {"voucherId": &voucher_id}).await?;
        inventory_collection.delete_many(doc! {"voucherId": &voucher_id}).await?;
        for (index, entry) in ledger_entries.iter().enumerate() {
            let mut entity = bson::to_document(entry)?;
            let id = format!("vle-{voucher_id}-{index}");
            entity.insert("_id", &id);
            entity.insert("id", id);
            entity.insert("voucherId", voucher_id.as_str());
            ledger_collection.insert_one(entity).await?;
        }
        for (index, entry) in inventory_entries.iter().enumerate() {
            let mut entity = bson::to_document(entry)?;
            let id = format!("vie-{voucher_id}-{index}");
            entity.insert("_id", &id);
            entity.insert("id", id);
            entity.insert("voucherId", voucher_id.as_str());
            inventory_collection.insert_one(entity).await?;
        }
    }
    summary.collections_written += 3;
    database.collection::<Document>("sync_audit_logs").insert_one(doc! {
        "_id": format!("audit-{company_id}-{last_updated_at_iso}"), "id": format!("audit-{company_id}-{last_updated_at_iso}"),
        "companyId": &company_id, "triggerType": "AUTOMATIC", "startedAt": &last_updated_at_iso,
        "completedAt": &last_updated_at_iso, "status": "SUCCESS",
        "mastersSynced": masters_synced as i64,
        "vouchersSynced": vouchers_synced as i64
    }).await?;
    summary.collections_written += 1;
    summary.records_skipped = snapshot.categories.iter().filter(|category| category.error.is_some()).map(|category| category.records.len() as u64).sum();
    summary.warnings = snapshot.categories.iter().filter_map(|category| category.error.as_ref().map(|error| format!("{} was skipped: {error}", category.label))).collect();

    Ok(summary)
}

pub async fn get_last_updated_at(uri: &str, database_name: &str, company_guid: &str) -> Result<Option<String>> {
    validate_database_name(database_name)?;
    let client = create_client(uri).await?;
    ping(&client, database_name).await?;
    let company_id = format!("comp-{company_guid}");
    let company = client.database(database_name).collection::<Document>("companies")
        .find_one(doc! { "_id": company_id }).await?;
    Ok(company.and_then(|document| document.get_str("lastSyncAt").ok().map(str::to_owned)))
}

pub async fn load_snapshot(uri: &str, database_name: &str, source: &TallySnapshot) -> Result<TallySnapshot> {
    validate_database_name(database_name)?;
    let client = create_client(uri).await?;
    ping(&client, database_name).await?;
    Ok(source.clone())
}
