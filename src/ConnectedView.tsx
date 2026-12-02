import { Activity, Building2, ChevronDown, CircleAlert, RefreshCw, Server } from 'lucide-react';
import type { BusinessSyncStatus } from './api/sync';
import type { AppPreferences, Connection, Progress } from './types';

type Props = {
  connection: Connection;
  preferences: AppPreferences;
  preferencesLoaded: boolean;
  selected: string;
  busy: boolean;
  error: string;
  progress: Progress | null;
  syncStatus: BusinessSyncStatus | null;
  syncStatusLoading: boolean;
  syncStatusError: string;
  onDisconnect: () => void;
  onRefreshSyncStatus: () => void;
  onSavePreferences: (preferences: AppPreferences) => void;
  onSelectCompany: (companyGuid: string) => void;
  onSetError: (message: string) => void;
};

const syncIntervals = [1, 5, 15, 30, 60, 120, 180];

export default function ConnectedView({
  connection,
  preferences,
  preferencesLoaded,
  selected,
  busy,
  error,
  progress,
  syncStatus,
  syncStatusLoading,
  syncStatusError,
  onDisconnect,
  onRefreshSyncStatus,
  onSavePreferences,
  onSelectCompany,
  onSetError,
}: Props) {
  function updateInterval(value: string) {
    const interval = Number(value);
    if (!syncIntervals.includes(interval)) {
      onSetError('Choose a valid sync interval.');
      return;
    }

    onSetError('');
    onSavePreferences({ ...preferences, syncIntervalMinutes: interval });
  }

  const progressPercent = progress
    ? Math.min(100, (progress.current / Math.max(progress.total, 1)) * 100)
    : 0;
  const formatDateTime = (value: string | null) => {
    if (!value) return 'Not available';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? value
      : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' }).format(date);
  };
  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_72%_8%,rgba(223,235,215,0.55),transparent_32%),#f7f8f5] text-[#202b2a]">
      <div className="mx-auto flex min-h-screen w-full max-w-[1080px] flex-col px-6 py-6 max-[1020px]:px-[18px] max-[640px]:py-4">
        <div className="flex flex-1 flex-col justify-center">
          <section className="mb-6 flex min-h-[190px] items-center justify-between gap-6 px-5 pb-2 max-[1020px]:min-h-[170px] max-[1020px]:px-0 max-[560px]:min-h-0 max-[560px]:pb-5">
            <div>
              <div className="flex items-center gap-[9px] font-mono text-[10px] font-medium tracking-[1.7px] text-[#718078]">
                <span className="h-px w-[18px] bg-[#9bb884]" />
                TALLY TO LEDGERCONSOLE
              </div>
              <h1 className="mb-3 mt-4 font-sans text-[42px] font-bold leading-[1.02] tracking-[-1.8px] text-[#243632] max-[640px]:text-[34px]">
                Tally sync,<br /><em className="not-italic text-[#738574]">made simple.</em>
              </h1>
              <p className="m-0 max-w-[440px] text-[13px] leading-[1.65] text-[#738078]">
                Connect to an open TallyPrime company. Scheduled syncs send its data securely to LedgerConsole.
              </p>
            </div>
            <div className="relative mr-8 grid h-[150px] w-[150px] shrink-0 place-items-center max-[1020px]:mr-2 max-[560px]:hidden">
              <div className="absolute inset-[3px] rounded-full border border-[#e3e9df]" />
              <div className="absolute inset-6 rounded-full border border-dashed border-[#d4ded0]" />
              <div className="grid h-[72px] w-[72px] place-items-center rounded-full border border-[#d9e4d2] bg-[#e9f0e3] text-[#59734d] shadow-[0_0_0_10px_rgba(231,239,225,0.54)]">
                <Activity size={32} strokeWidth={1.5} />
              </div>
              <span className="absolute right-[39px] top-[15px] h-2 w-2 rounded-full border-2 border-[#f7f8f5] bg-[#9ab77f]" />
              <span className="absolute bottom-[32px] left-[22px] h-2 w-2 rounded-full border-2 border-[#f7f8f5] bg-[#d7bd78]" />
              <span className="absolute bottom-16 right-1 h-2 w-2 rounded-full border-2 border-[#f7f8f5] bg-[#a6b9b5]" />
            </div>
          </section>

          <section className="rounded-2xl border border-[#e4e8e1] bg-white px-6 py-5 shadow-[0_14px_38px_rgba(37,52,44,0.055)] max-[640px]:px-4">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#e5ebdf] bg-[#f0f4ed] text-[#647d5b]">
                <Server size={19} />
              </div>
              <div className="min-w-0">
                <h2 className="m-0 font-sans text-base font-bold text-[#263a33]">Tally connection</h2>
                <p className="mt-1 text-xs text-[#929b93]">Connected to Tally running locally on this PC.</p>
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-2 max-[480px]:flex-col max-[480px]:items-end">
                <div className="flex items-center gap-[7px] rounded-full border border-[#dce9d5] bg-[#f2f8ef] px-3 py-2 font-mono text-[10px] text-[#4a8059]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#65a26d]" />
                  Connected
                </div>
                <button
                  type="button"
                  className="h-[34px] rounded-md border border-[#eadbd5] bg-white px-3 font-sans text-[11px] font-semibold text-[#965746] transition hover:border-[#e3c9bf] hover:bg-[#fff5f1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9bd98] disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={onDisconnect}
                  disabled={busy}
                >
                  Disconnect
                </button>
              </div>
            </div>

            <div className="mt-6 grid gap-3 md:grid-cols-[minmax(0,1.3fr)_minmax(300px,1fr)]">
              <label className="block rounded-xl border border-[#e7ebe4] bg-[#fbfcfa] p-3.5 transition focus-within:border-[#a9bd98] focus-within:ring-2 focus-within:ring-[#eff4e9]">
                <span className="mb-2 block font-mono text-[9px] font-medium tracking-[1px] text-[#929b91]">TALLY COMPANY</span>
                <span className="relative block">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#81947b]" size={16} />
                  <select
                    className="h-10 w-full cursor-pointer appearance-none rounded-lg border border-[#e2e8de] bg-white pl-10 pr-10 font-sans text-[13px] text-[#263830] outline-none transition hover:border-[#cbd7c3] focus:border-[#91ad7c] focus:ring-2 focus:ring-[#eff4e9] disabled:cursor-not-allowed disabled:bg-[#f5f7f3] disabled:opacity-65"
                    aria-label="Tally company"
                    value={selected}
                    onChange={(event) => onSelectCompany(event.target.value)}
                    disabled={!connection.companies.length || busy}
                  >
                    <option value="">Select a company</option>
                    {connection.companies.map((company) => (
                      <option key={company.sourceGuid} value={company.sourceGuid}>{company.name}</option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#81947b]" size={16} />
                </span>
              </label>

              <div className="rounded-xl border border-[#e7ebe4] bg-[#fbfcfa] p-3.5">
                <div className="flex h-full items-center gap-3 max-[480px]:flex-wrap">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#e5ebdf] bg-[#f2f6ee] text-[#708564]">
                    <RefreshCw size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <label htmlFor="sync-interval" className="block font-sans text-xs font-semibold text-[#53604f]">Automatic sync</label>
                    <span className="mt-1 block text-[10px] text-[#99a197]">While LedgerConnect is open</span>
                  </div>
                  <select
                    id="sync-interval"
                    className="h-9 min-w-[145px] rounded-md border border-[#e2e8de] bg-white px-2.5 font-sans text-[11px] text-[#415345] outline-none focus:border-[#a9bd98] focus:ring-2 focus:ring-[#eff4e9] disabled:cursor-wait disabled:opacity-65 max-[480px]:w-full"
                    value={preferences.syncIntervalMinutes}
                    disabled={!preferencesLoaded}
                    onChange={(event) => updateInterval(event.target.value)}
                  >
                    {syncIntervals.map((minutes) => (
                      <option key={minutes} value={minutes}>
                        Every {minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'}` : `${minutes / 60} hour${minutes === 60 ? '' : 's'}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {progress && (
              <div className="mt-5 rounded-lg border border-[#e8ede5] bg-[#fcfdfa] px-3.5 py-3" role="status" aria-live="polite">
                <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-[#738078]">
                  <span className="flex min-w-0 items-center gap-2">
                    <RefreshCw className="shrink-0 animate-spin text-[#77916c]" size={14} />
                    <span className="truncate">{progress.label}</span>
                  </span>
                  <span className="shrink-0 font-mono tabular-nums">{progress.current} / {progress.total}</span>
                </div>
                <div
                  className="h-1 overflow-hidden rounded-full bg-[#edf0ea]"
                  role="progressbar"
                  aria-label={progress.label}
                  aria-valuemin={0}
                  aria-valuemax={progress.total}
                  aria-valuenow={progress.current}
                >
                  <div className="h-full rounded-full bg-[#85a96c] transition-[width]" style={{ width: `${progressPercent}%` }} />
                </div>
              </div>
            )}

            {error && (
              <div className="mt-4 flex items-start gap-[9px] rounded-lg border border-[#f2ddd7] bg-[#fff5f2] px-3 py-3 text-[11px] leading-relaxed text-[#994e3e]" role="alert">
                <CircleAlert className="mt-px shrink-0" size={16} />
                <span className="min-w-0 flex-1">{error}</span>
                <button
                  type="button"
                  className="cursor-pointer border-0 bg-transparent text-[17px] leading-none text-[#994e3e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9bd98]"
                  onClick={() => onSetError('')}
                  aria-label="Dismiss error"
                >
                  ×
                </button>
              </div>
            )}
          </section>

          <section className="mt-4 rounded-2xl border border-[#e4e8e1] bg-white px-6 py-5 shadow-[0_14px_38px_rgba(37,52,44,0.055)] max-[640px]:px-4" aria-labelledby="sync-status-heading">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 id="sync-status-heading" className="m-0 font-sans text-base font-bold text-[#263a33]">Latest sync status</h2>
                <p className="mt-1 text-xs text-[#929b93]">Business-wide sync status from LedgerConsole.</p>
              </div>
              <button
                type="button"
                className="flex h-[34px] items-center gap-2 rounded-md border border-[#e2e8de] bg-white px-3 font-sans text-[11px] font-semibold text-[#53604f] transition hover:bg-[#f7faf4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9bd98] disabled:cursor-wait disabled:opacity-60"
                onClick={onRefreshSyncStatus}
                disabled={syncStatusLoading}
              >
                <RefreshCw size={13} className={syncStatusLoading ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>

            {syncStatusLoading && !syncStatus && (
              <p className="mt-4 text-xs text-[#738078]" role="status">Loading sync status…</p>
            )}
            {syncStatusError && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#f2ddd7] bg-[#fff5f2] px-3 py-3 text-[11px] leading-relaxed text-[#994e3e]" role="alert">
                <CircleAlert className="mt-px shrink-0" size={15} />
                <span>Could not load sync status: {syncStatusError}</span>
              </div>
            )}
            {syncStatus && (
              <div className="mt-4 rounded-xl border border-[#e7ebe4] bg-[#fbfcfa] p-3.5">
                <span className="block font-mono text-[9px] font-medium tracking-[1px] text-[#929b91]">LAST SUCCESSFUL SYNC</span>
                <span className="mt-2 block text-[13px] font-semibold text-[#34483b]">{formatDateTime(syncStatus.last_successful_sync_at)}</span>
              </div>
            )}
          </section>

        </div>
      </div>
    </main>
  );
}
