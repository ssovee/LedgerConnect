export type Company = { sourceGuid: string; name: string; booksFrom?: string | null; startingFrom?: string | null; details: unknown };
export type Connection = { connected: boolean; latencyMs: number; companies: Company[]; message: string };
export type Category = { id: string; label: string; records: Record<string, unknown>[]; rawXml?: string | null; error?: string | null };
export type Snapshot = { company: Company; collectedAt: string; categories: Category[] };
export type Progress = { current: number; total: number; label: string };
export type AppPreferences = { autoConnect: boolean; syncIntervalMinutes: number; selectedCompanyGuid?: string | null; mobileNumber?: string | null };
export type AuthStep = 'idle' | 'verify';
export type MongoMigrationResponse = { snapshot: Snapshot; summary: { lastUpdatedAt: string } };
