import { useEffect, useRef, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import AuthScreen from './AuthScreen';
import ConnectedView from './ConnectedView';
import { ApiError, onBusinessAuthExpired, setBusinessToken as setApiBusinessToken } from './api/client';
import { setupAuthenticator, verifyAuthenticator as verifyBusinessAuthenticator } from './api/auth';
import type { AuthenticatorSetup } from './api/types';
import type { AppPreferences, AuthStep, Connection, MongoMigrationResponse, Progress, Snapshot } from './types';

const DEFAULT_PREFERENCES: AppPreferences = { autoConnect: true, syncIntervalMinutes: 15, selectedCompanyGuid: null, mobileNumber: null };
const INDIAN_MOBILE_PATTERN = /^[6-9]\d{9}$/;

function toNationalMobileNumber(value: string | null | undefined) {
  const digits = value?.replace(/\D/g, '') ?? '';
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits.length === 10 ? digits : '';
}

function toIndianMobileNumber(value: string) {
  const digits = value.replace(/\D/g, '');
  return INDIAN_MOBILE_PATTERN.test(digits) ? `+91${digits}` : null;
}

export default function App() {
  const [mobile, setMobile] = useState('');
  const [authStep, setAuthStep] = useState<AuthStep>('idle');
  const [authCode, setAuthCode] = useState('');
  const [authCodeVisible, setAuthCodeVisible] = useState(false);
  const [authSetup, setAuthSetup] = useState<AuthenticatorSetup | null>(null);
  const [businessToken, setBusinessToken] = useState('');
  const [authenticatorAlreadySet, setAuthenticatorAlreadySet] = useState(false);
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
  const authJustVerifiedRef = useRef(false);
  const desktopApp = isTauri();

  const settings = { host: '127.0.0.1', port: 9000, timeoutSeconds: 20 };

  useEffect(() => onBusinessAuthExpired(() => {
    setBusinessToken('');
    setConnection(null);
    setSelected('');
    setSnapshot(null);
    setActiveTab('');
    setQuery('');
    setBusy(false);
    setProgress(null);
    setAuthStep('idle');
    setAuthSetup(null);
    setAuthCode('');
    setAuthCodeVisible(false);
    setAuthenticatorAlreadySet(false);
    busyRef.current = false;
    autoSyncRef.current = false;
    authJustVerifiedRef.current = false;
    setError('Your session expired. Please sign in again.');
  }), []);

  useEffect(() => {
    if (!desktopApp) { setPreferencesLoaded(true); return; }
    let active = true;
    invoke<AppPreferences>('load_app_preferences')
      .then((saved) => { if (active) { setPreferences(saved); setMobile(toNationalMobileNumber(saved.mobileNumber)); } })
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
    if (!desktopApp || !preferencesLoaded || !preferences.autoConnect || !businessToken || authJustVerifiedRef.current) return;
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
  }, [desktopApp, preferencesLoaded, mongoConfigured, mongoDatabase, businessToken]);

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
    setBusinessToken('');
    setApiBusinessToken(null);
    authJustVerifiedRef.current = false;
    setAuthStep('idle');
    setAuthSetup(null);
    setAuthCode('');
    setAuthCodeVisible(false);
    await savePreferences({ ...preferences, autoConnect: false, selectedCompanyGuid: null });
  }

  async function connect() {
    if (!desktopApp) { setError('This browser preview cannot connect to Tally. Run `npm run tauri:dev` from the LedgerConnect project folder to open the desktop app, then connect there.'); return; }
    if (authStep !== 'idle') return;
    const mobileNumber = toIndianMobileNumber(mobile);
    if (!mobileNumber) { setError('Enter a valid 10-digit Indian mobile number starting with 6 through 9.'); return; }
    busyRef.current = true;
    setBusy(true); setError(''); setAuthSetup(null); setAuthenticatorAlreadySet(false);
    try {
      const result = await setupAuthenticator(mobileNumber);
      setAuthSetup(result);
      setAuthCode('');
      setAuthCodeVisible(false);
      setAuthStep('verify');
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409 && /already enrolled/i.test(reason.message)) {
        setAuthenticatorAlreadySet(true);
        setAuthSetup(null);
        setAuthCode('');
        setAuthCodeVisible(true);
        setAuthStep('verify');
      } else setError(reason instanceof Error ? reason.message : String(reason));
    }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function verifyAuthenticator() {
    if (!/^\d{6}$/.test(authCode)) { setError('Enter the current six-digit code from your authenticator app.'); return; }
    const mobileNumber = toIndianMobileNumber(mobile);
    if (!mobileNumber) { setError('Enter a valid 10-digit Indian mobile number starting with 6 through 9.'); return; }
    busyRef.current = true;
    setBusy(true); setError('');
    try {
      const result = await verifyBusinessAuthenticator(mobileNumber, authCode);
      authJustVerifiedRef.current = true;
      setBusinessToken(result.token);
      setAuthStep('idle'); setAuthSetup(null); setAuthCode('');
      setAuthCodeVisible(false);
      await connectToTally();
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function connectToTally() {
    busyRef.current = true;
    setBusy(true); setError(''); setConnection(null); setSnapshot(null);
    try {
      const result = await invoke<Connection>('test_tally_connection', { settings });
      const company = result.companies.find((item) => item.sourceGuid === preferences.selectedCompanyGuid) ?? result.companies[0];
      setConnection(result); setSelected(company?.sourceGuid ?? '');
      await savePreferences({ ...preferences, autoConnect: true, selectedCompanyGuid: company?.sourceGuid ?? null, mobileNumber: toIndianMobileNumber(mobile) });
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

  if (!connection) return <AuthScreen
    mobile={mobile} setMobile={setMobile} busy={busy} preferencesLoaded={preferencesLoaded} desktopApp={desktopApp}
    authStep={authStep} authSetup={authSetup} authCode={authCode} setAuthCode={setAuthCode}
    authCodeVisible={authCodeVisible} setAuthCodeVisible={setAuthCodeVisible} authenticatorAlreadySet={authenticatorAlreadySet}
    progress={progress} error={error} setError={setError} onConnect={() => void connect()} onVerify={() => void verifyAuthenticator()}
    onCancel={() => { setAuthStep('idle'); setAuthSetup(null); setAuthCode(''); setAuthCodeVisible(false); setError(''); }}
  />;

  return <ConnectedView
    connection={connection} preferences={preferences} preferencesLoaded={preferencesLoaded} selected={selected} snapshot={snapshot}
    busy={busy} error={error} progress={progress} activeTab={activeTab} query={query} mongoConfigured={mongoConfigured}
    mongoLastUpdatedAt={mongoLastUpdatedAt} onDisconnect={() => void disconnect()}
    onSavePreferences={(next) => { void savePreferences(next); }}
    onSelectCompany={(companyGuid) => { setSelected(companyGuid); void savePreferences({ ...preferences, selectedCompanyGuid: companyGuid || null }); if (companyGuid) void showData(companyGuid); }}
    onShowData={(companyGuid) => { void showData(companyGuid); }} onSetActiveTab={setActiveTab} onSetQuery={setQuery} onSetError={setError}
  />;
}
