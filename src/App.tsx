import { useCallback, useEffect, useRef, useState } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import AuthScreen from './AuthScreen';
import ConnectedView from './ConnectedView';
import { ApiError, onBusinessAuthExpired, setBusinessToken as setApiBusinessToken } from './api/client';
import { setupAuthenticator, verifyAuthenticator as verifyBusinessAuthenticator } from './api/auth';
import { getBusinessSyncStatus, syncTallySnapshot, type BusinessSyncStatus } from './api/sync';
import type { AuthenticatorSetup } from './api/types';
import type { AppPreferences, AuthStep, Connection, Progress, Snapshot } from './types';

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [syncStatus, setSyncStatus] = useState<BusinessSyncStatus | null>(null);
  const [syncStatusLoading, setSyncStatusLoading] = useState(false);
  const [syncStatusError, setSyncStatusError] = useState('');
  const syncStatusRequestRef = useRef(0);
  const busyRef = useRef(false);
  const autoSyncRef = useRef(false);
  const authJustVerifiedRef = useRef(false);
  const desktopApp = isTauri();

  const settings = { host: '127.0.0.1', port: 9000, timeoutSeconds: 20 };

  const refreshSyncStatus = useCallback(async () => {
    const requestId = ++syncStatusRequestRef.current;
    setSyncStatusLoading(true);
    setSyncStatusError('');
    try {
      const status = await getBusinessSyncStatus();
      if (requestId === syncStatusRequestRef.current) setSyncStatus(status);
    } catch (reason) {
      if (requestId === syncStatusRequestRef.current) {
        setSyncStatusError(reason instanceof Error ? reason.message : String(reason));
      }
    } finally {
      if (requestId === syncStatusRequestRef.current) setSyncStatusLoading(false);
    }
  }, []);

  const syncAndRefreshStatus = useCallback(async (snapshot: Snapshot) => {
    try {
      await syncTallySnapshot(snapshot);
    } finally {
      await refreshSyncStatus();
    }
  }, [refreshSyncStatus]);

  useEffect(() => onBusinessAuthExpired(() => {
    setBusinessToken('');
    setConnection(null);
    setSelected('');
    setSyncStatus(null);
    setSyncStatusError('');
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
    if (desktopApp) {
      void invoke('clear_business_token').catch((reason) => {
        setError(`Your session expired, but the saved login could not be cleared: ${String(reason)}`);
      });
    }
  }), [desktopApp]);

  useEffect(() => {
    if (!businessToken || !connection?.connected) {
      syncStatusRequestRef.current += 1;
      setSyncStatusLoading(false);
      setSyncStatus(null);
      setSyncStatusError('');
      return;
    }
    void refreshSyncStatus();
  }, [businessToken, connection?.connected, refreshSyncStatus]);

  useEffect(() => {
    if (!desktopApp) { setPreferencesLoaded(true); return; }
    let active = true;
    const restoreSession = async () => {
      const errors: string[] = [];
      try {
        const saved = await invoke<AppPreferences>('load_app_preferences');
        if (active) {
          setPreferences(saved);
          setMobile(toNationalMobileNumber(saved.mobileNumber));
        }
      } catch (reason) {
        errors.push(`Could not load app preferences: ${String(reason)}`);
      }

      try {
        const savedToken = await invoke<string | null>('load_business_token');
        if (active && savedToken) {
          setApiBusinessToken(savedToken);
          setBusinessToken(savedToken);
        }
      } catch (reason) {
        errors.push(`Could not restore the saved login session: ${String(reason)}`);
      }

      if (active) {
        if (errors.length) setError(errors.join(' '));
        setPreferencesLoaded(true);
      }
    };
    void restoreSession();
    return () => { active = false; };
  }, [desktopApp]);

  useEffect(() => {
    if (!desktopApp) return;
    let unlisten: (() => void) | undefined;
    listen<Progress>('tally-data-progress', (event) => setProgress(event.payload)).then((fn) => { unlisten = fn; });
    return () => unlisten?.();
  }, [desktopApp]);

  useEffect(() => {
    if (!desktopApp || !preferencesLoaded || !businessToken || authJustVerifiedRef.current) return;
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
          const snapshot = await invoke<Snapshot>('show_tally_data', { settings, selectedCompanyGuid: company.sourceGuid });
          if (!active) return;
          await syncAndRefreshStatus(snapshot);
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
  }, [desktopApp, preferencesLoaded, businessToken, syncAndRefreshStatus]);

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
        const snapshot = await invoke<Snapshot>('show_tally_data', { settings, selectedCompanyGuid: selected });
        if (!active) return;
        await syncAndRefreshStatus(snapshot);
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
  }, [desktopApp, preferencesLoaded, connection?.connected, selected, preferences.syncIntervalMinutes, syncAndRefreshStatus]);

  async function savePreferences(next: AppPreferences) {
    setPreferences(next);
    if (!desktopApp) return;
    try { await invoke('save_app_preferences', { preferences: next }); }
    catch (reason) { setError(`Could not save preferences: ${String(reason)}`); }
  }

  async function disconnect() {
    let tokenClearError = '';
    if (desktopApp) {
      try { await invoke('clear_business_token'); }
      catch (reason) { tokenClearError = `Could not clear the saved login session: ${String(reason)}`; }
    }
    setConnection(null);
    setSelected('');
    setSyncStatus(null);
    setSyncStatusError('');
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
    if (tokenClearError) setError(tokenClearError);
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
      try { await invoke('save_business_token', { token: result.token }); }
      catch (reason) {
        setApiBusinessToken(null);
        throw new Error(`Could not save your login session securely: ${String(reason)}`);
      }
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
    setBusy(true); setError(''); setConnection(null);
    try {
      const result = await invoke<Connection>('test_tally_connection', { settings });
      const company = result.companies.find((item) => item.sourceGuid === preferences.selectedCompanyGuid) ?? result.companies[0];
      setConnection(result); setSelected(company?.sourceGuid ?? '');
      await savePreferences({ ...preferences, autoConnect: true, selectedCompanyGuid: company?.sourceGuid ?? null, mobileNumber: toIndianMobileNumber(mobile) });
      if (company) {
        setProgress({ current: 0, total: 12, label: 'Syncing company data' });
        const snapshot = await invoke<Snapshot>('show_tally_data', { settings, selectedCompanyGuid: company.sourceGuid });
        await syncAndRefreshStatus(snapshot);
      }
    } catch (reason) { setError(`Could not connect or sync Tally data: ${String(reason)}`); }
    finally { busyRef.current = false; setBusy(false); setProgress(null); }
  }

  async function syncCompanyData(companyGuid = selected) {
    if (!desktopApp) { setError('Open LedgerConnect as a Tauri desktop app to sync Tally data.'); return; }
    if (!companyGuid) return;
    busyRef.current = true;
    setBusy(true); setError(''); setProgress({ current: 0, total: 12, label: 'Syncing company data' });
    try {
      const snapshot = await invoke<Snapshot>('show_tally_data', { settings, selectedCompanyGuid: companyGuid });
      await syncAndRefreshStatus(snapshot);
    } catch (reason) { setError(`Could not sync Tally data: ${String(reason)}`); }
    finally { busyRef.current = false; setBusy(false); setProgress(null); }
  }

  if (!connection) return <AuthScreen
    mobile={mobile} setMobile={setMobile} busy={busy} preferencesLoaded={preferencesLoaded} desktopApp={desktopApp}
    authStep={authStep} authSetup={authSetup} authCode={authCode} setAuthCode={setAuthCode}
    authCodeVisible={authCodeVisible} setAuthCodeVisible={setAuthCodeVisible} authenticatorAlreadySet={authenticatorAlreadySet}
    progress={progress} error={error} setError={setError} onConnect={() => void connect()} onVerify={() => void verifyAuthenticator()}
    sessionActive={Boolean(businessToken)} onRetryConnection={() => void connectToTally()} onDisconnect={() => void disconnect()}
    onCancel={() => { setAuthStep('idle'); setAuthSetup(null); setAuthCode(''); setAuthCodeVisible(false); setError(''); }}
  />;

  return <ConnectedView
    connection={connection} preferences={preferences} preferencesLoaded={preferencesLoaded} selected={selected}
    busy={busy} error={error} progress={progress} onDisconnect={() => void disconnect()}
    syncStatus={syncStatus} syncStatusLoading={syncStatusLoading} syncStatusError={syncStatusError}
    onRefreshSyncStatus={() => void refreshSyncStatus()}
    onSavePreferences={(next) => { void savePreferences(next); }}
    onSelectCompany={(companyGuid) => { setSelected(companyGuid); void savePreferences({ ...preferences, selectedCompanyGuid: companyGuid || null }); if (companyGuid) void syncCompanyData(companyGuid); }}
    onSetError={setError}
  />;
}
