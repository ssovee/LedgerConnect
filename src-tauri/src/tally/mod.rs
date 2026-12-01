use std::time::Duration;

use anyhow::{anyhow, Result};
use reqwest::Client;

use crate::{models::{CompanyInfo, ConnectionSettings}, xml::{parse_xml, XmlNode}};

pub struct TallyClient { client: Client, endpoint: String }

impl TallyClient {
    pub fn new(settings: &ConnectionSettings) -> Result<Self> {
        let client = Client::builder().timeout(Duration::from_secs(settings.timeout_seconds.clamp(2, 180))).build()?;
        Ok(Self { client, endpoint: settings.endpoint() })
    }

    pub async fn post_xml(&self, request_xml: &str) -> Result<String> {
        let response = self.client.post(&self.endpoint)
            .header(reqwest::header::CONTENT_TYPE, "text/xml; charset=utf-8")
            .body(request_xml.to_owned()).send().await
            .map_err(|error| anyhow!("Tally at {} did not respond: {error}", self.endpoint))?;
        let status = response.status();
        let xml = response.text().await.map_err(|error| anyhow!("Could not read Tally response: {error}"))?;
        if !status.is_success() {
            let details: String = xml.chars().take(500).collect();
            return Err(anyhow!("Tally HTTP error: {status}: {details}"));
        }
        Ok(xml)
    }

    pub async fn discover_companies(&self) -> Result<(String, String)> {
        let request = companies_request_xml();
        let response = self.post_xml(&request).await?;
        validate_response(&response)?;
        Ok((request, response))
    }

    pub async fn export_collection(&self, category: &str) -> Result<(String, String)> {
        let request = self.collection_request(category)?;
        let response = self.post_xml(&request).await?;
        validate_response(&response)?;
        Ok((request, response))
    }

    fn collection_request(&self, category: &str) -> Result<String> {
        let (collection, object_type, fetch) = collection_spec(category)
            .ok_or_else(|| anyhow!("Unsupported Tally data category: {category}"))?;
        Ok(collection_request_xml(collection, object_type, fetch))
    }
}

pub fn parse_companies(xml: &str) -> Result<Vec<CompanyInfo>> {
    let root = parse_xml(xml)?;
    let mut nodes = Vec::new();
    root.descendants("COMPANY", &mut nodes);
    if nodes.is_empty() && (root.field("COMPNAME").is_some() || root.field("NAME").is_some()) { nodes.push(&root); }
    let mut companies = Vec::new();
    for node in nodes {
        let name = field(node, &["NAME", "COMPNAME"]).unwrap_or_default();
        if name.trim().is_empty() { continue; }
        let source_guid = field(node, &["GUID", "COMPGUID"]).unwrap_or_else(|| format!("tally-name-{}", name.trim().to_lowercase()));
        companies.push(CompanyInfo { source_guid, name,
            books_from: field(node, &["BOOKSFROM", "COMPBOOKSFROM"]),
            starting_from: field(node, &["FINANCIALYEARFROM", "STARTINGFROM", "COMPSTARTFROM"]),
            details: node.to_json(),
        });
    }
    Ok(companies)
}

pub fn companies_request_xml() -> String {
    r#"<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Data</TYPE><ID>List of Companies</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT></STATICVARIABLES><TDL><TDLMESSAGE><REPORT NAME="List of Companies"><FORMS>List of Companies</FORMS></REPORT><FORM NAME="List of Companies"><PARTS>List of Companies</PARTS></FORM><PART NAME="List of Companies"><LINES>Company Line</LINES><REPEAT>Company Line : Company Collection</REPEAT><SCROLLED>Vertical</SCROLLED></PART><LINE NAME="Company Line"><FIELDS>CompName, CompGuid, CompBooksFrom, CompStartFrom</FIELDS></LINE><FIELD NAME="CompName"><SET>$Name</SET></FIELD><FIELD NAME="CompGuid"><SET>$Guid</SET></FIELD><FIELD NAME="CompBooksFrom"><SET>$BooksFrom</SET></FIELD><FIELD NAME="CompStartFrom"><SET>$StartingFrom</SET></FIELD><COLLECTION NAME="Company Collection"><TYPE>Company</TYPE></COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>"#.to_owned()
}

pub fn collection_request_xml(collection: &str, object_type: &str, fetch: &str) -> String {
    format!(r#"<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>{}</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT></STATICVARIABLES><TDL><TDLMESSAGE><COLLECTION NAME="{}" ISMODIFY="No"><TYPE>{}</TYPE><FETCH>{}</FETCH></COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>"#,
        xml_escape(collection), xml_escape(collection), xml_escape(object_type), xml_escape(fetch))
}

fn collection_spec(category: &str) -> Option<(&'static str, &'static str, &'static str)> {
    Some(match category {
        "groups" => ("LlcGroupCollection", "Group", "Name, Parent, IsRevenue, IsDeemedPositive, Guid, AlterID"),
        "ledgers" => ("LlcLedgerCollection", "Ledger", "Name, Parent, OpeningBalance, ClosingBalance, MailingName, Address, StateName, CountryName, PartyGSTIN, IncomeTaxNumber, Email, LedgerPhone, Guid, AlterID"),
        "stock_groups" => ("LlcStockGroupCollection", "StockGroup", "Name, Parent, Guid, AlterID"),
        "stock_categories" => ("LlcStockCategoryCollection", "StockCategory", "Name, Parent, Guid, AlterID"),
        "stock_items" => ("LlcStockItemCollection", "StockItem", "Name, Parent, Category, BaseUnits, OpeningBalance, ClosingBalance, OpeningValue, ClosingValue, HSNCode, GSTRate, Guid, AlterID"),
        "units" => ("LlcUnitCollection", "Unit", "Name, Issimpleunit, DecimalPlaces, Guid, AlterID"),
        "godowns" => ("LlcGodownCollection", "Godown", "Name, Parent, Guid, AlterID"),
        "cost_categories" => ("LlcCostCategoryCollection", "CostCategory", "Name, AllocateRevenue, Guid, AlterID"),
        "cost_centres" => ("LlcCostCentreCollection", "CostCentre", "Name, Category, Parent, Guid, AlterID"),
        "voucher_types" => ("LlcVoucherTypeCollection", "VoucherType", "Name, Parent, NumberingMethod, Guid, AlterID"),
        "vouchers" => ("LlcVoucherCollection", "Voucher", "VoucherNumber, VoucherTypeName, Date, Reference, ReferenceDate, PartyLedgerName, Narration, Amount, IsInvoice, IsCancelled, IsOptional, Guid, AlterID, AllLedgerEntries.*, AllInventoryEntries.*"),
        _ => return None,
    })
}

pub fn element_for_category(category: &str) -> &'static str {
    match category { "groups" => "GROUP", "ledgers" => "LEDGER", "stock_groups" => "STOCKGROUP", "stock_categories" => "STOCKCATEGORY", "stock_items" => "STOCKITEM", "units" => "UNIT", "godowns" => "GODOWN", "cost_categories" => "COSTCATEGORY", "cost_centres" => "COSTCENTRE", "voucher_types" => "VOUCHERTYPE", "vouchers" => "VOUCHER", _ => "" }
}

pub fn validate_response(xml: &str) -> Result<()> {
    let root = parse_xml(xml).map_err(|error| anyhow!("Tally returned invalid XML: {error}"))?;
    if let Some(error) = root.find_first("LINEERROR") { return Err(anyhow!("Tally XML error: {}", error.text.trim())); }
    if let Some(status) = root.find_first("STATUS") {
        if status.text.trim() == "0" { return Err(anyhow!("Tally reported an unsuccessful request")); }
    }
    Ok(())
}

fn field(node: &XmlNode, alternatives: &[&str]) -> Option<String> { alternatives.iter().find_map(|name| node.field(name)) }
pub fn xml_escape(value: &str) -> String { value.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;").replace('\'', "&apos;") }
