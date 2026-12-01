import { useEffect, useRef, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Activity, Building2, Check, ChevronDown, CircleAlert, Database, Link2, LoaderCircle, RefreshCw, Server, ShieldCheck, Smartphone } from 'lucide-react';

type Company = { sourceGuid: string; name: string; booksFrom?: string | null; startingFrom?: string | null; details: unknown };
type Connection = { connected: boolean; latencyMs: number; companies: Company[]; message: string };
type Category = { id: string; label: string; records: Record<string, unknown>[]; rawXml?: string | null; error?: string | null };
type Snapshot = { company: Company; collectedAt: string; categories: Category[] };
type Progress = { current: number; total: number; label: string };
type AppPreferences = { autoConnect: boolean; syncIntervalMinutes: number; selectedCompanyGuid?: string | null; mobileNumber?: string | null };
type MongoMigrationResponse = { snapshot: Snapshot; summary: { lastUpdatedAt: string } };
const DEFAULT_PREFERENCES: AppPreferences = { autoConnect: true, syncIntervalMinutes: 15, selectedCompanyGuid: null, mobileNumber: null };
const SYNC_INTERVALS = [1, 5, 15, 30, 60, 120, 180];

const fmt = (value: unknown) => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};
const prettyDate = (value: string) => new Date(value).toLocaleString();

export default function App() {
  const [mobile, setMobile] = useState('');
  const [preferences, setPreferences] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [connection, setConnection] = useState<Connection | null>(null);
  const [selected, setSelected] = useState('');
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [activeTab, setActiveTab] = useState('');
  const [query, setQuery] = useState('');
  const [mongoConfigured, setMongoConfigured] = useState(false);
  const mongoDatabase = 'LedgerConsole';
  const [mongoLastUpdatedAt, setMongoLastUpdatedAt] = useState<string | null>(null);
  const busyRef = useRef(false);
  const autoSyncRef = useRef(false);
  const desktopApp = isTauri();

  const settings = { host: '127.0.0.1', port: 9000, timeoutSeconds: 20 };

  useEffect(() => {
    if (!desktopApp) { setPreferencesLoaded(true); return; }
    let active = true;
    invoke<AppPreferences>('load_app_preferences')
      .then((saved) => { if (active) { setPreferences(saved); setMobile(saved.mobileNumber ?? ''); } })
      .catch((reason) => { if (active) setError(`Could not load app preferences: ${String(reason)}`); })
      .finally(() => { if (active) setPreferencesLoaded(true); });
    return () => { active = false; };
  }, [desktopApp]);

  useEffect(() => {
    if (!desktopApp) return;
    invoke<boolean>('has_mongodb_connection').then(setMongoConfigured).catch(() => setMongoConfigured(false));
  }, [desktopApp]);

  useEffect(() => {
    if (!desktopApp || !mongoConfigured || !selected) return;
    let active = true;
    setMongoLastUpdatedAt(null);
    invoke<string | null>('get_mongodb_last_updated_at', { databaseName: mongoDatabase.trim(), companyGuid: selected })
      .then((timestamp) => { if (active) setMongoLastUpdatedAt(timestamp); })
      .catch(() => { if (active) setMongoLastUpdatedAt(null); });
    return () => { active = false; };
  }, [desktopApp, mongoConfigured, mongoDatabase, selected]);

  useEffect(() => {
    if (!desktopApp) return;
    let unlisten: (() => void) | undefined;
    listen<Progress>('tally-data-progress', (event) => setProgress(event.payload)).then((fn) => { unlisten = fn; });
    return () => unlisten?.();
  }, [desktopApp]);

  useEffect(() => {
    if (!desktopApp || !preferencesLoaded || !preferences.autoConnect) return;
    let active = true;
    const reconnect = async () => {
      if (!active) return;
      if (busyRef.current) { window.setTimeout(() => { void reconnect(); }, 200); return; }
      busyRef.current = true;
      setBusy(true);
      setError('');
      try {
        const result = await invoke<Connection>('test_tally_connection', { settings });
        if (!active) return;
        setConnection(result);
        const company = result.companies.find((item) => item.sourceGuid === preferences.selectedCompanyGuid) ?? result.companies[0];
        if (company) {
          setSelected(company.sourceGuid);
          setProgress({ current: 0, total: 12, label: 'Syncing company data' });
          const latest = mongoConfigured
            ? await invoke<MongoMigrationResponse>('migrate_tally_data_to_mongodb', { settings, selectedCompanyGuid: company.sourceGuid, databaseName: mongoDatabase.trim() })
            : null;
          const displayed = latest?.snapshot ?? await invoke<Snapshot>('show_tally_data', { settings, selectedCompanyGuid: company.sourceGuid });
          if (!active) return;
          setSnapshot(displayed);
          setActiveTab(displayed.categories.find((item) => !item.error)?.id ?? displayed.categories[0]?.id ?? '');
          if (latest) setMongoLastUpdatedAt(latest.summary.lastUpdatedAt);
        }
      } catch (reason) {
        if (active) setError(`Automatic Tally connection failed: ${String(reason)}`);
      } finally {
        busyRef.current = false;
        if (active) { setBusy(false); setProgress(null); }
      }
    };
    void reconnect();
    return () => { active = false; };
  }, [desktopApp, preferencesLoaded, mongoConfigured, mongoDatabase]);

  useEffect(() => {
    if (!desktopApp || !preferencesLoaded || !connection?.connected || !selected) return;
    let active = true;
    const sync = async () => {
      if (busyRef.current || autoSyncRef.current) return;
      busyRef.current = true;
      autoSyncRef.current = true;
      setBusy(true);
      setProgress({ current: 0, total: 12, label: 'Automatic data sync' });
      try {
        const synced = mongoConfigured
          ? await invoke<MongoMigrationResponse>('migrate_tally_data_to_mongodb', { settings, selectedCompanyGuid: selected, databaseName: mongoDatabase.trim() })
          : null;
        const latest = synced?.snapshot ?? await invoke<Snapshot>('show_tally_data', { settings, selectedCompanyGuid: selected });
        if (!active) return;
        setSnapshot(latest);
        setActiveTab((current) => current || latest.categories.find((item) => !item.error)?.id || '');
        if (mongoConfigured) {
          if (synced) setMongoLastUpdatedAt(synced.summary.lastUpdatedAt);
        }
        setError('');
      } catch (reason) {
        if (active) {
          setError(`Automatic data sync failed: ${String(reason)}`);
        }
      } finally {
        busyRef.current = false;
        autoSyncRef.current = false;
        if (active) { setBusy(false); setProgress(null); }
      }
    };
    const timer = window.setInterval(() => { void sync(); }, preferences.syncIntervalMinutes * 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [desktopApp, preferencesLoaded, connection?.connected, selected, preferences.syncIntervalMinutes, mongoConfigured, mongoDatabase]);

  async function savePreferences(next: AppPreferences) {
    setPreferences(next);
    if (!desktopApp) return;
    try { await invoke('save_app_preferences', { preferences: next }); }
    catch (reason) { setError(`Could not save preferences: ${String(reason)}`); }
  }

  async function disconnect() {
    setConnection(null);
    setSelected('');
    setSnapshot(null);
    setActiveTab('');
    setQuery('');
    setProgress(null);
    setError('');
    await savePreferences({ ...preferences, autoConnect: false, selectedCompanyGuid: null });
  }

  async function connect() {
    if (!desktopApp) { setError('This browser preview cannot connect to Tally. Run `npm run tauri:dev` from the LedgerConnect project folder to open the desktop app, then connect there.'); return; }
    const mobileDigits = mobile.replace(/\D/g, '');
    if (mobileDigits.length < 7 || mobileDigits.length > 15) { setError('Enter a valid mobile number with 7 to 15 digits.'); return; }
    busyRef.current = true;
    setBusy(true); setError(''); setConnection(null); setSnapshot(null);
    try {
      const result = await invoke<Connection>('test_tally_connection', { settings });
      const company = result.companies.find((item) => item.sourceGuid === preferences.selectedCompanyGuid) ?? result.companies[0];
      setConnection(result); setSelected(company?.sourceGuid ?? '');
      await savePreferences({ ...preferences, autoConnect: true, selectedCompanyGuid: company?.sourceGuid ?? null, mobileNumber: mobile.trim() });
      if (mongoConfigured && company) {
        setProgress({ current: 0, total: 12, label: 'Syncing company data' });
        const synced = await invoke<MongoMigrationResponse>('migrate_tally_data_to_mongodb', { settings, selectedCompanyGuid: company.sourceGuid, databaseName: mongoDatabase.trim() });
        setSnapshot(synced.snapshot);
        setActiveTab(synced.snapshot.categories.find((item) => !item.error)?.id ?? synced.snapshot.categories[0]?.id ?? '');
        setMongoLastUpdatedAt(synced.summary.lastUpdatedAt);
      }
    } catch (reason) { setError(String(reason)); }
    finally { busyRef.current = false; setBusy(false); setProgress(null); }
  }

  async function showData(companyGuid = selected) {
    if (!desktopApp) { setError('Open LedgerConnect as a Tauri desktop app to read Tally data.'); return; }
    if (!companyGuid) return;
    busyRef.current = true;
    setBusy(true); setError(''); setSnapshot(null); setProgress({ current: 0, total: 12, label: 'Refreshing company data' });
    try {
      const synced = mongoConfigured
        ? await invoke<MongoMigrationResponse>('migrate_tally_data_to_mongodb', { settings, selectedCompanyGuid: companyGuid, databaseName: mongoDatabase.trim() })
        : null;
      const result = synced?.snapshot ?? await invoke<Snapshot>('show_tally_data', { settings, selectedCompanyGuid: companyGuid });
      setSnapshot(result); setActiveTab(result.categories.find((item) => !item.error)?.id ?? result.categories[0]?.id ?? '');
      if (synced) {
        setMongoLastUpdatedAt(synced.summary.lastUpdatedAt);
      }
    } catch (reason) { setError(String(reason)); }
    finally { busyRef.current = false; setBusy(false); setProgress(null); }
  }

  const chosen = snapshot?.categories.find((item) => item.id === activeTab);
  const shownRecords = (chosen?.records ?? []).filter((record) => !query || JSON.stringify(record).toLowerCase().includes(query.toLowerCase()));
  const totalRecords = snapshot?.categories.reduce((sum, item) => sum + item.records.length, 0) ?? 0;
  const successfulCategories = snapshot?.categories.filter((item) => !item.error).length ?? 0;

  return <main className="shell">
    <div className="page">
      <section className="hero">
        <div><div className="eyebrow"><span className="eyebrow-line" /> DESKTOP DATA VIEWER</div><h1>Your Tally data,<br /><em>within reach.</em></h1><p>Connect to an open TallyPrime company and view its data here. Scheduled syncs keep it up to date.</p></div>
        <div className="hero-mark"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="mark-core"><Activity size={30} strokeWidth={1.5} /></div><span className="mark-dot dot-a" /><span className="mark-dot dot-b" /><span className="mark-dot dot-c" /></div>
      </section>
      <section className="connection-card">
        <div className="section-head"><div className="head-icon"><Server size={17} /></div><div><h2>Tally connection</h2><p>Enter your mobile number; LedgerConnect checks Tally locally on this PC.</p></div>{connection ? <div className="connection-actions"><div className="status-chip is-connected"><span />Connected</div><button className="disconnect-button" onClick={disconnect} disabled={busy}>Disconnect</button></div> : <div className="status-chip"><span />{desktopApp ? 'Not connected' : 'Browser preview'}</div>}</div>
        {!desktopApp && <div className="runtime-note"><CircleAlert size={16} /><div><strong>Open the desktop app to connect</strong><span>This page is running in Chrome. The Tally connector runs in LedgerConnect’s Tauri desktop window.</span><code>npm run tauri:dev</code></div></div>}
        <div className="connect-fields">
          <label className="field mobile-field"><span>MOBILE NUMBER</span><div className="input-wrap mobile-wrap"><Smartphone className="mobile-prefix" size={15} /><input aria-label="Mobile number" type="tel" autoComplete="tel" maxLength={20} value={mobile} onChange={(event) => setMobile(event.target.value)} onBlur={() => { if (connection) void savePreferences({ ...preferences, mobileNumber: mobile.trim() }); }} onKeyDown={(event) => event.key === 'Enter' && connect()} placeholder="+91 98765 43210" disabled={busy || !preferencesLoaded} /></div></label>
          <button className="primary-button connect-button" onClick={connect} disabled={busy || !preferencesLoaded || !!connection}>{connection ? <Check size={16} /> : busy && !progress ? <LoaderCircle className="spin" size={16} /> : <Link2 size={16} />}{connection ? 'Connected' : busy && !progress ? 'Connecting…' : 'Connect to Tally'}{!connection && <span className="button-arrow">↗</span>}</button>
        </div>
        <div className="company-sync-row">
        <div className="sync-settings">
          <div className="sync-copy"><span className="sync-icon"><RefreshCw size={14} /></span><div><strong>Automatic data sync</strong><span>{connection ? 'Refreshes while LedgerConnect is open and connected.' : 'Starts after Tally connects.'}</span></div></div>
          <label className="interval-option"><span>SYNC EVERY</span><select value={preferences.syncIntervalMinutes} disabled={!preferencesLoaded} onChange={(event) => { void savePreferences({ ...preferences, syncIntervalMinutes: Number(event.target.value) }); }}>{SYNC_INTERVALS.map((minutes) => <option key={minutes} value={minutes}>Every {minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'}` : `${minutes / 60} hour${minutes === 60 ? '' : 's'}`}</option>)}</select></label>
        </div>
        <div className="company-row">
          <label className="field company-field"><div className="select-wrap"><Building2 size={16} /><select aria-label="Company" value={selected} onChange={(event) => { const companyGuid = event.target.value; setSelected(companyGuid); void savePreferences({ ...preferences, selectedCompanyGuid: companyGuid || null }); if (companyGuid) void showData(companyGuid); }} disabled={!connection?.companies.length || busy}><option value="">{connection ? 'Select company' : 'Connect to load companies'}</option>{connection?.companies.map((company) => <option key={company.sourceGuid} value={company.sourceGuid}>{company.name} - Company</option>)}</select><ChevronDown size={15} /></div></label>
        </div>
        </div>
        {busy && progress && <div className="progress-area"><div className="progress-copy"><span>{progress.label}</span><span>{progress.current} / {progress.total}</span></div><div className="progress-track"><div style={{ width: `${progress.current / progress.total * 100}%` }} /></div></div>}
        {error && <div className="error-note"><CircleAlert size={16} /><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}
      </section>

      <section className="data-section">
        <div className="data-title-row"><div><div className="eyebrow"><span className="eyebrow-line" /> LIVE RESPONSE</div><h2>Company data</h2></div>{(mongoLastUpdatedAt || snapshot) && <div className="freshness"><span className="fresh-dot" /> LAST UPDATED AT <span className="fresh-sep">·</span> {prettyDate(mongoLastUpdatedAt ?? snapshot!.collectedAt)}</div>}</div>
        {!snapshot ? <div className="empty-state"><div className="empty-art"><div className="empty-ring ring-1"/><div className="empty-ring ring-2"/><div className="empty-icon"><Database size={22} /></div><span className="empty-spark spark-1">✳</span><span className="empty-spark spark-2">·</span></div><h3>Nothing fetched yet</h3><p>Connect to Tally and select an open company. Data loads automatically.</p><div className="empty-foot"><ShieldCheck size={14} /> Data syncs automatically while LedgerConnect is open and connected.</div></div> : <>
          <div className="summary-strip"><div className="summary-company"><div className="company-avatar">{snapshot.company.name.slice(0, 1).toUpperCase()}</div><div><strong>{snapshot.company.name}</strong><span>Active Tally company</span></div></div><div className="summary-stat"><strong>{totalRecords.toLocaleString()}</strong><span>RECORDS RETURNED</span></div><div className="summary-stat"><strong>{successfulCategories}<small> / {snapshot.categories.length}</small></strong><span>DATA GROUPS READ</span></div><button className="icon-button" onClick={() => void showData()} disabled={busy} title="Refresh data"><RefreshCw size={16} /></button></div>
          <div className="data-workspace"><aside className="category-list"><div className="category-label">DATA GROUPS <span>{snapshot.categories.length}</span></div>{snapshot.categories.map((category) => <button key={category.id} className={`category-item ${activeTab === category.id ? 'selected' : ''}`} onClick={() => { setActiveTab(category.id); setQuery(''); }}><span className="category-name">{category.label}</span><span className={`count-badge ${category.error ? 'has-error' : ''}`}>{category.error ? '!' : category.records.length}</span></button>)}</aside><div className="records-panel"><div className="records-head"><div><h3>{chosen?.label ?? 'Data'}</h3><span>{chosen?.error ? 'This collection could not be read' : `${chosen?.records.length ?? 0} records`}</span></div><input className="search-input" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter records…" aria-label="Filter records" /></div>{chosen?.error ? <div className="collection-error"><CircleAlert size={17} /><div><strong>Could not read {chosen.label.toLowerCase()}</strong><p>{chosen.error}</p></div></div> : shownRecords.length ? <div className="record-table-wrap"><table><thead><tr><th>#</th><th>Name / number</th><th>Details</th></tr></thead><tbody>{shownRecords.map((record, index) => { const title = fmt(record.NAME ?? record.VOUCHERNUMBER ?? record.VOUCHERTYPENAME ?? record._text); const rest = Object.entries(record).filter(([key]) => !['_text', 'NAME'].includes(key)).slice(0, 5); return <tr key={`${title}-${index}`}><td className="row-index">{String(index + 1).padStart(2, '0')}</td><td className="record-name">{title}</td><td><div className="detail-chips">{rest.map(([key, value]) => <span key={key}><b>{key}</b> {fmt(value).slice(0, 72)}</span>)}</div></td></tr>; })}</tbody></table></div> : <div className="no-records">{chosen?.records.length ? 'No records match this filter.' : 'Tally returned no records in this group.'}</div>}
            {chosen?.rawXml && <details className="raw-xml"><summary>View raw Tally response</summary><pre>{chosen.rawXml}</pre></details>}
          </div></div>
          <div className="session-note"><ShieldCheck size={15} /><span>{mongoConfigured ? 'Synced automatically at the selected interval' : 'Displayed in memory only · closing the app clears this view'}</span><span className="note-company">{snapshot.company.name}</span></div>
        </>}
      </section>
      <footer className="footer"><span>LEDGERCONNECT <i>·</i> TALLY DATA VIEWER</span><span><span className="footer-dot" /> AUTOMATIC SYNC ENABLED</span></footer>
    </div>
  </main>;
}
