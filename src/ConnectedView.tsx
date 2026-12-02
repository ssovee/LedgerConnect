import { Activity, Building2, ChevronDown, CircleAlert, Database, RefreshCw, Server, ShieldCheck } from 'lucide-react';
import type { Category, Connection, Progress, Snapshot } from './types';
import type { AppPreferences } from './types';

const fmt = (value: unknown) => value === null || value === undefined || value === '' ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value);
const prettyDate = (value: string) => new Date(value).toLocaleString();

type Props = {
  connection: Connection; preferences: AppPreferences; preferencesLoaded: boolean; selected: string; snapshot: Snapshot | null;
  busy: boolean; error: string; progress: Progress | null; activeTab: string; query: string; mongoConfigured: boolean;
  mongoLastUpdatedAt: string | null; onDisconnect: () => void; onSavePreferences: (next: AppPreferences) => void;
  onSelectCompany: (guid: string) => void; onShowData: (guid?: string) => void; onSetActiveTab: (id: string) => void;
  onSetQuery: (query: string) => void; onSetError: (error: string) => void;
};

export default function ConnectedView(p: Props) {
  const chosen = p.snapshot?.categories.find((item) => item.id === p.activeTab);
  const shownRecords = (chosen?.records ?? []).filter((record) => !p.query || JSON.stringify(record).toLowerCase().includes(p.query.toLowerCase()));
  const totalRecords = p.snapshot?.categories.reduce((sum, item) => sum + item.records.length, 0) ?? 0;
  const successfulCategories = p.snapshot?.categories.filter((item) => !item.error).length ?? 0;

  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_72%_8%,rgba(223,235,215,0.55),transparent_32%),#f7f8f5] text-[#202b2a]">
      <div className="mx-auto flex w-full max-w-[1000px] flex-col px-5 py-[18px] max-[1020px]:px-[18px] max-[1020px]:pt-[22px]">
        <section className="flex min-h-[158px] items-center justify-between px-[18px] pb-5 max-[1020px]:min-h-[145px] max-[1020px]:px-0">
          <div>
            <div className="flex items-center gap-[9px] font-mono text-[10px] font-medium tracking-[1.7px] text-[#718078]"><span className="h-px w-[18px] bg-[#9bb884]" />DESKTOP DATA VIEWER</div>
            <h1 className="mb-[9px] mt-[13px] font-sans text-[38px] font-bold leading-[1.02] tracking-[-1.7px] text-[#243632]">Your Tally data,<br /><em className="not-italic text-[#738574]">within reach.</em></h1>
            <p className="m-0 max-w-[390px] text-xs leading-[1.55] text-[#738078]">Connect to an open TallyPrime company and view its data here. Scheduled syncs keep it up to date.</p>
          </div>
          <div className="relative mr-7 grid h-[132px] w-[132px] shrink-0 place-items-center max-[1020px]:mr-0">
            <div className="absolute inset-[3px] rounded-full border border-[#e3e9df]" />
            <div className="absolute inset-6 rounded-full border border-dashed border-[#d4ded0]" />
            <div className="grid h-[66px] w-[66px] place-items-center rounded-full border border-[#d9e4d2] bg-[#e9f0e3] text-[#59734d] shadow-[0_0_0_9px_rgba(231,239,225,0.54)]">
              <Activity size={30} strokeWidth={1.5} />
            </div>
            <span className="absolute right-[35px] top-[15px] h-2 w-2 rounded-full border-2 border-[#f7f8f5] bg-[#9ab77f]" />
            <span className="absolute bottom-[30px] left-[22px] h-2 w-2 rounded-full border-2 border-[#f7f8f5] bg-[#d7bd78]" />
            <span className="absolute bottom-14 right-1 h-2 w-2 rounded-full border-2 border-[#f7f8f5] bg-[#a6b9b5]" />
          </div>
        </section>

        <section className="rounded-xl border border-[#e4e8e1] bg-white px-[19px] py-4 shadow-[0_10px_30px_rgba(37,52,44,0.035)]">
          <div className="flex items-center gap-2.5">
            <div className="grid h-[31px] w-[31px] shrink-0 place-items-center rounded-[9px] bg-[#f0f4ed] text-[#647d5b]"><Server size={17} /></div>
            <div className="min-w-0">
              <h2 className="mb-[3px] mt-0 font-sans text-[15px] font-bold text-[#263a33]">Tally connection</h2>
              <p className="m-0 text-[11px] text-[#929b93]">Connected to Tally running locally on this PC.</p>
            </div>
            <div className="ml-auto flex items-center gap-2">
              <div className="flex items-center gap-[7px] rounded-full border border-[#dce9d5] bg-[#f2f8ef] px-[9px] py-1.5 font-mono text-[10px] text-[#4a8059]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#65a26d]" />Connected
              </div>
              <button className="h-[30px] rounded-md border border-[#eadbd5] bg-white px-2.5 font-sans text-[10px] font-semibold text-[#965746] hover:border-[#e3c9bf] hover:bg-[#fff5f1] disabled:cursor-not-allowed disabled:opacity-50" onClick={p.onDisconnect} disabled={p.busy}>Disconnect</button>
            </div>
          </div>

          <div className="ml-[46px] mt-2.5 flex items-center gap-2.5 max-[1020px]:ml-0 max-[1020px]:gap-2">
            <div className="order-2 flex shrink-0 items-center justify-between gap-2.5 rounded-[7px] border border-[#edf0e9] bg-[#fbfcfa] px-[9px] py-[7px] max-[1020px]:gap-1.5 max-[1020px]:px-2 max-[1020px]:py-1.5">
              <div className="flex min-w-0 items-center gap-[9px] max-[1020px]:gap-1.5">
                <span className="grid h-[25px] w-[25px] shrink-0 place-items-center rounded-[7px] border border-[#e5ebdf] bg-[#f2f6ee] text-[#708564]"><RefreshCw size={14} /></span>
                <div><strong className="block font-sans text-[10px] font-semibold text-[#53604f]">Automatic data sync</strong><span className="mt-0.5 hidden text-[9px] text-[#99a197]">Refreshes while LedgerConnect is open and connected.</span></div>
              </div>
              <label className="flex shrink-0 items-center gap-[9px] max-[1020px]:gap-1.5">
                <span className="whitespace-nowrap font-mono text-[9px] font-medium tracking-[.8px] text-[#929b91]">SYNC EVERY</span>
                <select
                  className="h-[30px] min-w-[140px] rounded-[5px] border border-[#e2e8de] bg-white px-[9px] font-sans text-[10px] text-[#415345] outline-none focus:border-[#a9bd98] focus:ring-2 focus:ring-[#eff4e9] disabled:cursor-wait disabled:opacity-65 max-[1020px]:min-w-[125px]"
                  value={p.preferences.syncIntervalMinutes}
                  disabled={!p.preferencesLoaded}
                  onChange={(event) => p.onSavePreferences({ ...p.preferences, syncIntervalMinutes: Number(event.target.value) })}
                >
                  {[1, 5, 15, 30, 60, 120, 180].map((minutes) => (
                    <option key={minutes} value={minutes}>Every {minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'}` : `${minutes / 60} hour${minutes === 60 ? '' : 's'}`}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="order-1 min-w-[180px] flex-1 max-[1020px]:min-w-0">
              <label className="block w-full">
                <span className="sr-only">Company</span>
                <div className="flex h-[37px] items-center gap-[9px] rounded-[7px] border border-[#e0e6dd] bg-[#fbfcfa] px-[11px] text-[#81947b] focus-within:border-[#9eb78a] focus-within:ring-[3px] focus-within:ring-[#eff4e9]">
                  <Building2 size={16} />
                  <select className="min-w-0 flex-1 appearance-none bg-transparent font-sans text-xs text-[#263830] outline-none disabled:cursor-not-allowed disabled:opacity-60" aria-label="Company" value={p.selected} onChange={(event) => p.onSelectCompany(event.target.value)} disabled={!p.connection.companies.length || p.busy}>
                    <option value="">Select company</option>
                    {p.connection.companies.map((company) => <option key={company.sourceGuid} value={company.sourceGuid}>{company.name} - Company</option>)}
                  </select>
                  <ChevronDown size={15} />
                </div>
              </label>
            </div>
          </div>

          {p.progress && (
            <div className="ml-[46px] mt-3 max-[1020px]:ml-0">
              <div className="mb-1.5 flex justify-between text-[10px] text-[#738078]"><span>{p.progress.label}</span><span>{p.progress.current} / {p.progress.total}</span></div>
              <div className="h-[3px] overflow-hidden rounded-full bg-[#edf0ea]">
                <div className="h-full rounded-full bg-[#85a96c] transition-[width]" style={{ width: `${p.progress.total ? p.progress.current / p.progress.total * 100 : 0}%` }} />
              </div>
            </div>
          )}
          {p.error && (
            <div className="ml-[46px] mt-3 flex items-start gap-[9px] rounded-[7px] border border-[#f2ddd7] bg-[#fff5f2] px-3 py-[11px] text-[11px] leading-relaxed text-[#994e3e] max-[1020px]:ml-0">
              <CircleAlert className="mt-px shrink-0" size={16} />
              <span className="flex-1">{p.error}</span>
              <button className="cursor-pointer border-0 bg-transparent text-[17px] leading-none text-[#994e3e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9bd98]" onClick={() => p.onSetError('')} aria-label="Dismiss error">×</button>
            </div>
          )}
        </section>

        <section className="mt-[26px]">
          <div className="mb-3 flex items-end justify-between px-1">
            <div>
              <div className="flex items-center gap-[9px] font-mono text-[10px] font-medium tracking-[1.7px] text-[#718078]"><span className="h-px w-[18px] bg-[#9bb884]" />LIVE RESPONSE</div>
              <h2 className="mb-0 mt-[7px] font-sans text-xl font-bold tracking-[-.7px] text-[#293b34]">Company data</h2>
            </div>
            {(p.mongoLastUpdatedAt || p.snapshot) && (
              <div className="flex items-center gap-[7px] pb-[3px] font-mono text-[9px] tracking-[.4px] text-[#879188]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#65a26d]" />LAST UPDATED AT <span className="text-[#bbc2b9]">·</span> {prettyDate(p.mongoLastUpdatedAt ?? p.snapshot!.collectedAt)}
              </div>
            )}
          </div>

          {!p.snapshot ? (
            <div className="flex h-[220px] flex-col items-center justify-center rounded-[11px] border border-dashed border-[#dce3d8] bg-white/55">
              <div className="relative mb-2.5 grid h-[77px] w-[77px] place-items-center">
                <div className="absolute inset-0 rounded-full border border-[#e4eadd]" />
                <div className="absolute inset-3 rounded-full border border-dashed border-[#e4eadd]" />
                <div className="grid h-[41px] w-[41px] place-items-center rounded-xl bg-[#eff4eb] text-[#798d6e]"><Database size={22} /></div>
                <span className="absolute right-0 top-0 text-sm text-[#afc19c]">✳</span>
                <span className="absolute bottom-0 left-0 text-xl text-[#afc19c]">·</span>
              </div>
              <h3 className="my-[7px] font-sans text-sm font-bold text-[#34443b]">Nothing fetched yet</h3>
              <p className="m-0 text-[11px] text-[#89938b]">Connect to Tally and select an open company. Data loads automatically.</p>
              <div className="mt-[21px] flex w-4/5 items-center justify-center gap-[7px] border-t border-[#e9ede6] pt-[13px] text-[10px] text-[#9aa39a]">
                <ShieldCheck size={14} /> Data syncs automatically while LedgerConnect is open and connected.
              </div>
            </div>
          ) : (
            <>
              <div className="flex min-h-[62px] items-center gap-[18px] rounded-[9px] border border-[#e4e8e1] bg-white px-[13px]">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <div className="grid h-[35px] w-[35px] shrink-0 place-items-center rounded-[9px] bg-[#ecf2e7] font-sans text-sm font-bold text-[#5c7850]">{p.snapshot.company.name.slice(0, 1).toUpperCase()}</div>
                  <div className="min-w-0"><strong className="block truncate font-sans text-xs font-bold text-[#34453b]">{p.snapshot.company.name}</strong><span className="mt-[3px] block text-[10px] text-[#939c94]">Active Tally company</span></div>
                </div>
                <div className="min-w-[125px] border-l border-[#edf0eb] pl-[19px]">
                  <strong className="font-sans text-base font-bold text-[#32473a]">{totalRecords.toLocaleString()}</strong>
                  <span className="mt-[3px] block font-mono text-[9px] tracking-[.5px] text-[#97a097]">RECORDS RETURNED</span>
                </div>
                <div className="min-w-[125px] border-l border-[#edf0eb] pl-[19px]">
                  <strong className="font-sans text-base font-bold text-[#32473a]">{successfulCategories}<small className="text-[11px] text-[#9da69c]"> / {p.snapshot.categories.length}</small></strong>
                  <span className="mt-[3px] block font-mono text-[9px] tracking-[.5px] text-[#97a097]">DATA GROUPS READ</span>
                </div>
                <button className="grid h-[31px] w-[31px] shrink-0 place-items-center rounded-[7px] border border-[#e4e9e1] bg-white text-[#718571] hover:bg-[#f2f6ef] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9bd98] disabled:cursor-not-allowed disabled:opacity-50" onClick={() => p.onShowData()} disabled={p.busy} title="Refresh data">
                  <RefreshCw size={16} />
                </button>
              </div>

              <div className="mt-[9px] grid min-h-[260px] grid-cols-[185px_minmax(0,1fr)] overflow-hidden rounded-[9px] border border-[#e4e8e1] bg-white">
                <aside className="border-r border-[#edf0eb] bg-[#fcfdfb] px-2 py-2.5">
                  <div className="flex justify-between px-[9px] pb-2.5 font-mono text-[9px] font-medium tracking-[1px] text-[#919b91]">DATA GROUPS <span className="text-[#a7afa6]">{p.snapshot.categories.length}</span></div>
                  {p.snapshot.categories.map((category: Category) => (
                    <button
                      key={category.id}
                      className={`flex h-[29px] w-full cursor-pointer items-center justify-between rounded px-[9px] text-left text-[11px] ${p.activeTab === category.id ? 'bg-[#edf3e8] font-semibold text-[#3e5c43]' : 'text-[#65736a] hover:bg-[#f5f7f2]'}`}
                      onClick={() => { p.onSetActiveTab(category.id); p.onSetQuery(''); }}
                    >
                      <span className="min-w-0 truncate">{category.label}</span>
                      <span className={`font-mono text-[10px] ${category.error ? 'text-[#ba6653]' : 'text-[#89978a]'}`}>{category.error ? '!' : category.records.length}</span>
                    </button>
                  ))}
                </aside>

                <div className="min-w-0">
                  <div className="flex h-[55px] items-center justify-between border-b border-[#edf0eb] px-[17px]">
                    <div className="min-w-0"><h3 className="mb-[3px] mt-0 truncate font-sans text-[13px] font-bold text-[#33443b]">{chosen?.label ?? 'Data'}</h3><span className="text-[10px] text-[#9aa39b]">{chosen?.error ? 'This collection could not be read' : `${chosen?.records.length ?? 0} records`}</span></div>
                    <input className="h-[30px] w-[180px] rounded-[5px] border border-[#e9ece7] px-2.5 text-[10px] text-[#3f5145] outline-none placeholder:text-[#a3aba3] focus:border-[#acc097]" value={p.query} onChange={(event) => p.onSetQuery(event.target.value)} placeholder="Filter records…" aria-label="Filter records" />
                  </div>
                  {chosen?.error ? (
                    <div className="m-[18px] flex gap-2.5 rounded-[7px] border border-[#f2e2dc] bg-[#fff8f5] p-[13px] text-[11px] text-[#a35c4a]">
                      <CircleAlert size={17} />
                      <div><strong>Could not read {chosen.label.toLowerCase()}</strong><p className="mb-0 mt-[5px] break-words text-[10px] text-[#876e66]">{chosen.error}</p></div>
                    </div>
                  ) : shownRecords.length ? (
                    <div className="max-h-[330px] overflow-auto">
                      <table className="w-full border-collapse text-left">
                        <thead className="sticky top-0 z-[1] bg-[#fbfcfa]">
                          <tr><th className="w-10 border-b border-[#edf0eb] py-[9px] pl-[17px] pr-2.5 font-mono text-[9px] font-medium tracking-[.7px] text-[#99a198]">#</th><th className="w-[175px] border-b border-[#edf0eb] px-2.5 py-[9px] font-mono text-[9px] font-medium tracking-[.7px] text-[#99a198]">Name / number</th><th className="border-b border-[#edf0eb] px-2.5 py-[9px] font-mono text-[9px] font-medium tracking-[.7px] text-[#99a198]">Details</th></tr>
                        </thead>
                        <tbody>
                          {shownRecords.map((record, index) => {
                            const title = fmt(record.NAME ?? record.VOUCHERNUMBER ?? record.VOUCHERTYPENAME ?? record._text);
                            const rest = Object.entries(record).filter(([key]) => !['_text', 'NAME'].includes(key)).slice(0, 5);
                            return (
                              <tr key={`${title}-${index}`}>
                                <td className="border-b border-[#f0f2ee] px-2.5 py-2.5 pl-[17px] align-top font-mono text-[10px] text-[#b1b8b0]">{String(index + 1).padStart(2, '0')}</td>
                                <td className="max-w-[190px] break-words border-b border-[#f0f2ee] px-2.5 py-2.5 align-top text-[10px] font-semibold text-[#405247]">{title}</td>
                                <td className="border-b border-[#f0f2ee] px-2.5 py-2.5 align-top text-[10px] text-[#737f76]">
                                  <div className="flex flex-wrap gap-1">
                                    {rest.map(([key, value]) => <span className="max-w-[260px] overflow-hidden text-ellipsis whitespace-nowrap rounded border border-[#edf0ea] bg-[#f5f7f3] px-1.5 py-1 text-[#78837b]" key={key}><b className="mr-1 font-mono text-[8px] font-medium text-[#89977d]">{key}</b> {fmt(value).slice(0, 72)}</span>)}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="grid h-[180px] place-items-center text-[11px] text-[#9ba49b]">{chosen?.records.length ? 'No records match this filter.' : 'Tally returned no records in this group.'}</div>
                  )}
                  {chosen?.rawXml && (
                    <details className="border-t border-[#edf0eb] px-4 py-2.5 text-[10px] text-[#77837b]">
                      <summary className="cursor-pointer">View raw Tally response</summary>
                      <pre className="max-h-[240px] overflow-auto whitespace-pre-wrap break-all rounded bg-[#f7f8f5] p-2.5 font-mono text-[9px] leading-relaxed text-[#58635b]">{chosen.rawXml}</pre>
                    </details>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-[7px] px-0.5 py-[9px] text-[10px] text-[#89948b]">
                <ShieldCheck className="shrink-0 text-[#77916c]" size={15} />
                <span>{p.mongoConfigured ? 'Synced automatically at the selected interval' : 'Displayed in memory only · closing the app clears this view'}</span>
                <span className="ml-auto truncate font-mono text-[10px] text-[#9ba49b]">{p.snapshot.company.name}</span>
              </div>
            </>
          )}
        </section>

        <footer className="mx-[3px] mt-5 flex justify-between border-t border-[#e5e9e2] pt-[11px] font-mono text-[9px] tracking-[.8px] text-[#a0a8a0]">
          <span>LEDGERCONNECT <i className="px-[3px] not-italic text-[#c1c8bf]">·</i> TALLY DATA VIEWER</span>
          <span className="flex items-center gap-1.5"><span className="h-[5px] w-[5px] rounded-full bg-[#65a26d]" /> AUTOMATIC SYNC ENABLED</span>
        </footer>
      </div>
    </main>
  );
}
