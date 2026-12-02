import { apiClient } from './client';
import type { Category, Snapshot } from '../types';

type BusinessSyncRecord = {
  data_type: string;
  external_id: string;
  company_id: string;
  date?: string;
  data: Record<string, unknown>;
};

type BusinessSyncResponse = {
  sync_id: string;
  status: 'success';
  records_received: number;
  records_upserted: number;
  finished_at: string;
};

export type BusinessSyncStatus = {
  last_successful_sync_at: string | null;
};

const DATA_TYPES: Record<string, string> = {
  company_info: 'companies',
  groups: 'groups',
  ledgers: 'ledger_accounts',
  stock_groups: 'stock_groups',
  stock_categories: 'stock_categories',
  stock_items: 'stock_items',
  units: 'units',
  godowns: 'godowns',
  cost_categories: 'cost_categories',
  cost_centres: 'cost_centres',
  voucher_types: 'voucher_types',
  vouchers: 'vouchers',
};

const MAX_RECORDS_PER_REQUEST = 10_000;
const MAX_REQUEST_BYTES = 15 * 1024 * 1024;
const REQUEST_OVERHEAD_BYTES = 128;
const encoder = new TextEncoder();

function tallyText(value: unknown): string | undefined {
  if (typeof value === 'string') return value.trim() || undefined;
  if (typeof value === 'number') return String(value);
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return tallyText((value as Record<string, unknown>)._text);
  }
  return undefined;
}

function recordDate(record: Record<string, unknown>) {
  const date = tallyText(record.DATE);
  if (!date) return undefined;
  if (/^\d{8}$/.test(date)) return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
  return date;
}

function externalId(category: Category, record: Record<string, unknown>, index: number, companyId: string) {
  const sourceId = category.id === 'company_info'
    ? tallyText(record.sourceGuid) ?? companyId
    : tallyText(record.GUID) ?? tallyText(record.MASTERID) ?? tallyText(record.ID);

  let recordId = sourceId;
  if (!recordId && category.id === 'vouchers') {
    const number = tallyText(record.VOUCHERNUMBER);
    const date = recordDate(record);
    if (number && date) {
      recordId = `voucher:${tallyText(record.VOUCHERTYPENAME) ?? 'unknown'}:${number}:${date}`;
    }
  }
  if (!recordId) {
    const name = tallyText(record.NAME) ?? tallyText(record._text);
    if (name) {
      const context = [tallyText(record.PARENT), tallyText(record.CATEGORY)].filter(Boolean).join(':');
      recordId = context ? `${category.id}:${context}:${name}` : `${category.id}:${name}`;
    }
  }
  if (!recordId) {
    throw new Error(`Cannot sync ${category.label} record ${index + 1}: no stable Tally identifier or name was found.`);
  }

  const id = category.id === 'company_info' ? recordId : `${companyId}:${recordId}`;
  if (encoder.encode(id).length > 512) throw new Error(`Cannot sync ${category.label} record ${index + 1}: its external identifier exceeds 512 characters.`);
  return id;
}

function toSyncRecords(snapshot: Snapshot): BusinessSyncRecord[] {
  const records: BusinessSyncRecord[] = [];

  snapshot.categories.forEach((category) => {
    if (category.error) return;
    const dataType = DATA_TYPES[category.id];
    if (!dataType) throw new Error(`Cannot sync unsupported Tally category "${category.id}".`);

    category.records.forEach((record, index) => {
      const date = recordDate(record);
      records.push({
        data_type: dataType,
        external_id: externalId(category, record, index, snapshot.company.sourceGuid),
        company_id: snapshot.company.sourceGuid,
        ...(date ? { date } : {}),
        data: record,
      });
    });
  });

  if (!records.length) throw new Error('Tally returned no records to sync.');
  return records;
}

function batchRecords(records: BusinessSyncRecord[]) {
  const batches: BusinessSyncRecord[][] = [];
  let batch: BusinessSyncRecord[] = [];
  let batchBytes = 0;

  records.forEach((record) => {
    const recordBytes = encoder.encode(JSON.stringify(record)).length;
    if (recordBytes + REQUEST_OVERHEAD_BYTES > MAX_REQUEST_BYTES) {
      throw new Error(`Tally record "${record.external_id}" exceeds the sync API request-size limit.`);
    }
    const commaBytes = batch.length ? 1 : 0;
    if (batch.length && (batch.length >= MAX_RECORDS_PER_REQUEST || batchBytes + recordBytes + commaBytes + REQUEST_OVERHEAD_BYTES > MAX_REQUEST_BYTES)) {
      batches.push(batch);
      batch = [];
      batchBytes = 0;
    }
    batchBytes += recordBytes + (batch.length ? 1 : 0);
    batch.push(record);
  });

  if (batch.length) batches.push(batch);
  return batches;
}

export async function syncTallySnapshot(snapshot: Snapshot) {
  const records = toSyncRecords(snapshot);
  const batches = batchRecords(records);
  const runId = `ledgerconnect-${crypto.randomUUID()}`;

  for (const [index, batch] of batches.entries()) {
    const syncId = `${runId}-${index + 1}`;
    await apiClient.post<BusinessSyncResponse>('/business/sync', {
      sync_id: syncId,
      records: batch,
    });
  }
}

export async function getBusinessSyncStatus() {
  const response = await apiClient.get<BusinessSyncStatus>('/business/sync/status');
  return response.data;
}
