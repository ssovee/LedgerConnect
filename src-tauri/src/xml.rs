use anyhow::{anyhow, Result};
use quick_xml::{events::Event, Reader};
use serde_json::{Map, Value};

#[derive(Debug, Clone, Default)]
pub struct XmlNode {
    pub name: String,
    pub attributes: Map<String, Value>,
    pub text: String,
    pub children: Vec<XmlNode>,
}

impl XmlNode {
    pub fn field(&self, requested: &str) -> Option<String> {
        if requested.eq_ignore_ascii_case("NAME") {
            if let Some(value) = self.attributes.get("NAME").and_then(Value::as_str) {
                return Some(value.to_string());
            }
        }
        self.children
            .iter()
            .find(|child| child.name.eq_ignore_ascii_case(requested))
            .map(|child| child.text.trim().to_string())
            .filter(|value| !value.is_empty())
    }

    pub fn find_first(&self, requested: &str) -> Option<&XmlNode> {
        if self.name.eq_ignore_ascii_case(requested) {
            return Some(self);
        }
        self.children.iter().find_map(|child| child.find_first(requested))
    }

    pub fn descendants<'a>(&'a self, requested: &str, out: &mut Vec<&'a XmlNode>) {
        if self.name.eq_ignore_ascii_case(requested) {
            out.push(self);
        }
        for child in &self.children {
            child.descendants(requested, out);
        }
    }

    pub fn to_json(&self) -> Value {
        let mut object = self.attributes.clone();
        if !self.text.trim().is_empty() {
            object.insert("_text".into(), Value::String(self.text.trim().to_string()));
        }
        for child in &self.children {
            let value = child.to_json();
            if let Some(existing) = object.get_mut(&child.name) {
                if let Value::Array(items) = existing {
                    items.push(value);
                } else {
                    let first = existing.take();
                    *existing = Value::Array(vec![first, value]);
                }
            } else {
                object.insert(child.name.clone(), value);
            }
        }
        Value::Object(object)
    }
}

pub fn parse_xml(xml: &str) -> Result<XmlNode> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(true);
    let mut stack: Vec<XmlNode> = Vec::new();
    let mut root = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(event)) => {
                let mut node = XmlNode { name: decode_name(event.name().as_ref()), ..Default::default() };
                for attribute in event.attributes().with_checks(false) {
                    let attribute = attribute?;
                    let key = decode_name(attribute.key.as_ref());
                    let value = String::from_utf8_lossy(attribute.value.as_ref()).to_string();
                    node.attributes.insert(key, Value::String(decode_entities(&value)));
                }
                stack.push(node);
            }
            Ok(Event::Empty(event)) => {
                let mut node = XmlNode { name: decode_name(event.name().as_ref()), ..Default::default() };
                for attribute in event.attributes().with_checks(false) {
                    let attribute = attribute?;
                    let key = decode_name(attribute.key.as_ref());
                    let value = String::from_utf8_lossy(attribute.value.as_ref()).to_string();
                    node.attributes.insert(key, Value::String(decode_entities(&value)));
                }
                attach(node, &mut stack, &mut root)?;
            }
            Ok(Event::Text(event)) => {
                if let Some(node) = stack.last_mut() {
                    node.text.push_str(&decode_entities(&String::from_utf8_lossy(event.as_ref())));
                }
            }
            Ok(Event::CData(event)) => {
                if let Some(node) = stack.last_mut() {
                    node.text.push_str(&String::from_utf8_lossy(event.as_ref()));
                }
            }
            Ok(Event::End(_)) => {
                let node = stack.pop().ok_or_else(|| anyhow!("Unexpected XML closing tag"))?;
                attach(node, &mut stack, &mut root)?;
            }
            Ok(Event::Eof) => break,
            Ok(_) => {}
            Err(error) => return Err(anyhow!("Invalid Tally XML: {error}")),
        }
    }
    root.ok_or_else(|| anyhow!("Tally returned an empty XML document"))
}

fn attach(node: XmlNode, stack: &mut [XmlNode], root: &mut Option<XmlNode>) -> Result<()> {
    if let Some(parent) = stack.last_mut() {
        parent.children.push(node);
    } else if root.is_none() {
        *root = Some(node);
    } else {
        return Err(anyhow!("Tally XML contains more than one root element"));
    }
    Ok(())
}

fn decode_name(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).to_string()
}

fn decode_entities(value: &str) -> String {
    value.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
        .replace("&quot;", "\"").replace("&apos;", "'")
}

pub fn collection_records(xml: &str, element_name: &str) -> Result<Vec<Value>> {
    let root = parse_xml(xml)?;
    let mut nodes = Vec::new();
    root.descendants(element_name, &mut nodes);
    let mut records = Vec::new();
    for node in nodes {
        let name = node.field("NAME").or_else(|| node.field("VOUCHERNUMBER")).or_else(|| node.field("VOUCHERTYPENAME"));
        if name.is_none() { continue; }
        if element_name.eq_ignore_ascii_case("VOUCHER")
            && node.field("VOUCHERTYPENAME").is_none()
            && node.field("GUID").is_none()
        {
            continue;
        }
        records.push(node.to_json());
    }
    Ok(records)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_repeated_tally_fields_and_attributes() {
        let xml = r#"<ENVELOPE><GROUP NAME="Current Assets"><GUID>g-1</GUID><PARENT>Primary</PARENT></GROUP><GROUP NAME="Bank Accounts"><GUID>g-2</GUID></GROUP></ENVELOPE>"#;
        let root = parse_xml(xml).unwrap();
        let groups = collection_records(xml, "GROUP").unwrap();
        assert_eq!(groups.len(), 2);
        assert_eq!(root.children[0].field("NAME").as_deref(), Some("Current Assets"));
        assert_eq!(root.children[0].field("GUID").as_deref(), Some("g-1"));
        assert_eq!(groups[0].fields.get("PARENT").map(String::as_str), Some("Primary"));
    }

    #[test]
    fn ignores_voucher_count_metadata() {
        let xml = r#"<ENVELOPE><CMPINFO><VOUCHER>0</VOUCHER></CMPINFO></ENVELOPE>"#;
        assert!(collection_records(xml, "VOUCHER").unwrap().is_empty());
    }
}
