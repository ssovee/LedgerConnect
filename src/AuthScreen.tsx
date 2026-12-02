import { useState } from 'react';
import { Check, CircleAlert, Copy, Link2, LoaderCircle, Server, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { AuthenticatorSetup } from './api/types';
import type { AuthStep, Progress } from './types';

type Props = {
  mobile: string; setMobile: (value: string) => void; busy: boolean; preferencesLoaded: boolean; desktopApp: boolean;
  authStep: AuthStep; authSetup: AuthenticatorSetup | null; authCode: string; setAuthCode: (value: string) => void;
  authCodeVisible: boolean; setAuthCodeVisible: (value: boolean) => void; authenticatorAlreadySet: boolean;
  progress: Progress | null; error: string; setError: (value: string) => void;
  sessionActive: boolean; onRetryConnection: () => void; onDisconnect: () => void;
  onConnect: () => void; onVerify: () => void; onCancel: () => void;
};

export default function AuthScreen(props: Props) {
  const [copied, setCopied] = useState(false);
  const restoringSession = !props.preferencesLoaded;
  const copyKey = async () => {
    if (!props.authSetup) return;
    await navigator.clipboard.writeText(props.authSetup.secret);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <main className="relative flex min-h-dvh w-full flex-col overflow-x-hidden bg-[radial-gradient(ellipse_at_18%_82%,rgba(226,237,218,0.42),transparent_35%),radial-gradient(ellipse_at_82%_15%,rgba(225,237,224,0.7),transparent_35%),#f7f8f5] text-[#202b2a]">
      <div className="mx-auto flex w-full max-w-[920px] flex-1 items-center px-4 py-6 sm:px-8 sm:py-8">
        <section className="relative max-h-[calc(100dvh-3rem)] w-full overflow-auto rounded-[20px] border border-[#e1e8df] bg-white p-5 shadow-[0_24px_70px_rgba(37,52,44,0.09)] before:absolute before:inset-x-0 before:top-0 before:h-1 before:rounded-t-[20px] before:bg-gradient-to-r before:from-[#728d65] before:via-[#c6dc9b] before:to-[#e6eedc] before:content-[''] sm:p-8 lg:p-10 max-[640px]:max-h-none max-[640px]:overflow-visible">
          <header className="mb-7 flex items-start gap-4 border-b border-[#e9eee7] pb-6 max-[640px]:mb-5 max-[640px]:gap-3 max-[640px]:pb-5">
            <span className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-[13px] border border-[#dfe8d9] bg-gradient-to-br from-[#f3f7ef] to-[#eaf1e4] text-[#5e7955]">
              <ShieldCheck size={22} />
            </span>
            <div className="min-w-0">
              <span className="mb-1.5 block font-mono text-[9px] font-medium tracking-[1.5px] text-[#819078]">
                {restoringSession ? 'RESTORING SESSION' : props.sessionActive ? 'SESSION ACTIVE' : 'SECURE ACCOUNT SETUP'}
              </span>
              <h1 className="m-0 text-[25px] font-bold leading-tight tracking-[-0.75px] text-[#263a33] max-[640px]:text-[22px]">
                {restoringSession ? 'Checking your saved session' : props.sessionActive ? 'Welcome back to LedgerConnect' : 'Connect your LedgerConnect account'}
              </h1>
              <p className="mt-1.5 text-xs leading-relaxed text-[#849087] max-[640px]:text-[11px]">
                {restoringSession
                  ? 'Looking for your securely saved login on this device.'
                  : props.sessionActive
                    ? 'Your login is active. Reconnect to Tally to continue syncing.'
                    : 'Verify your mobile number and set up an authenticator before connecting to Tally.'}
              </p>
            </div>
          </header>

          <div className="flex flex-wrap items-center gap-3 max-[640px]:items-start">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[11px] border border-[#e8eee4] bg-[#f0f4ed] text-[#647d5b]">
              <Server size={18} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="m-0 mb-1 text-base font-bold text-[#263a33]">Tally connection</h2>
              <p className="m-0 text-xs leading-relaxed text-[#929b93]">
                {restoringSession
                  ? 'Checking for an existing LedgerConsole session.'
                  : props.sessionActive
                    ? 'Your saved session will be used to connect and sync.'
                    : 'Enter your mobile number; LedgerConnect checks Tally locally on this PC.'}
              </p>
            </div>
          </div>

          {!props.desktopApp && (
            <div className="ml-[52px] mt-4 flex items-start gap-2.5 rounded-lg border border-[#e1e9d9] bg-[#f3f6ed] p-3 text-[11px] leading-relaxed text-[#627b56] max-[640px]:ml-0">
              <CircleAlert className="mt-0.5 shrink-0" size={16} />
              <div className="flex min-w-0 flex-col gap-1">
                <strong className="font-semibold text-[#465f3d]">Open the desktop app to connect</strong>
                <span className="text-[#74816f]">This page is running in Chrome. The Tally connector runs in LedgerConnect’s Tauri desktop window.</span>
                <code className="mt-1 w-fit rounded border border-[#e3e9de] bg-white px-2 py-1 font-mono text-[10px] text-[#536b49]">npm run tauri:dev</code>
              </div>
            </div>
          )}

          {restoringSession ? (
            <div className="ml-[52px] mt-6 flex items-center gap-2.5 rounded-lg border border-[#e1e9d9] bg-[#f3f6ed] p-3 text-xs text-[#627b56] max-[640px]:ml-0">
              <LoaderCircle className="animate-spin" size={16} />
              Restoring your secure session…
            </div>
          ) : props.sessionActive ? (
            <div className="ml-[52px] mt-6 rounded-[13px] border border-[#e3e9df] bg-[#fcfdfa] p-5 shadow-[0_8px_24px_rgba(37,52,44,0.035)] max-[640px]:ml-0 max-[640px]:p-4">
              <div className="flex items-start gap-2.5 text-[#67825d]">
                <ShieldCheck className="mt-0.5 shrink-0" size={18} />
                <div>
                  <strong className="block text-sm font-bold text-[#34473a]">Your session is saved securely</strong>
                  <span className="mt-1 block text-xs leading-relaxed text-[#89958a]">
                    You won’t need to sign in again unless your session expires or you sign out.
                  </span>
                </div>
              </div>
              <div className="ml-[27px] mt-4 flex flex-wrap items-center gap-3 max-[640px]:ml-0">
                <button
                  className="flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#293f37] px-4 text-xs font-semibold text-white hover:bg-[#385649] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9c28f] disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={props.onRetryConnection}
                  disabled={props.busy}
                >
                  {props.busy ? <LoaderCircle className="animate-spin" size={16} /> : <Link2 size={16} />}
                  {props.busy ? 'Connecting to Tally…' : 'Reconnect to Tally'}
                  {!props.busy && <span className="ml-1 text-base text-[#d8f780]">→</span>}
                </button>
                <button
                  className="h-10 px-1 text-[11px] text-[#77847a] hover:text-[#34473a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9c28f] disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={props.onDisconnect}
                  disabled={props.busy}
                >
                  Sign out
                </button>
              </div>
            </div>
          ) : (
            <div className="ml-[52px] mt-6 flex flex-col items-stretch gap-3 max-[640px]:ml-0">
              {props.authStep === 'idle' && (
                <>
                  <label className="flex min-w-0 flex-col gap-2">
                    <span className="font-mono text-[10px] font-medium tracking-[1.1px] text-[#879188]">MOBILE NUMBER</span>
                    <div className="flex h-12 items-center rounded-[9px] border border-[#e0e6dd] bg-[#fbfcfa] transition focus-within:border-[#9eb78a] focus-within:ring-[3px] focus-within:ring-[#eff4e9]">
                      <span className="ml-3 shrink-0 border-r border-[#e0e6dd] pr-3 font-mono text-[13px] text-[#647d5b]">+91</span>
                      <input
                        aria-label="Mobile number"
                        className="h-full min-w-0 flex-1 bg-transparent px-3 text-[13px] text-[#263830] outline-none placeholder:text-[#a0aaa0] disabled:cursor-not-allowed disabled:opacity-60"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        pattern="[6-9][0-9]{9}"
                        maxLength={10}
                        value={props.mobile}
                        onChange={(event) => props.setMobile(event.target.value.replace(/\D/g, '').slice(0, 10))}
                        onKeyDown={(event) => event.key === 'Enter' && props.onConnect()}
                        placeholder="98765 43210"
                        disabled={props.busy || !props.preferencesLoaded}
                      />
                    </div>
                    <span className="text-[10px] text-[#929b93]">Enter 10 digits, starting with 6 through 9.</span>
                  </label>
                  <button
                    className="flex h-12 items-center justify-center gap-2 rounded-[9px] bg-[#293f37] px-4 text-xs font-semibold text-white shadow-[0_5px_12px_rgba(41,63,55,0.16)] transition hover:-translate-y-px hover:bg-[#385649] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9c28f] disabled:cursor-not-allowed disabled:opacity-50"
                    onClick={props.onConnect}
                    disabled={props.busy || !props.preferencesLoaded}
                  >
                    {props.busy && !props.progress ? <LoaderCircle className="animate-spin" size={16} /> : <Link2 size={16} />}
                    {props.busy && !props.progress ? 'Setting up…' : 'Continue securely'}
                    <span className="ml-1 text-base text-[#d8f780]">→</span>
                  </button>
                </>
              )}
            </div>
          )}

          {!props.sessionActive && props.authStep === 'verify' && (
            <div className="ml-[52px] mt-5 rounded-[13px] border border-[#e3e9df] bg-[#fcfdfa] p-5 shadow-[0_8px_24px_rgba(37,52,44,0.035)] max-[640px]:ml-0 max-[640px]:p-4">
              <div className="flex items-start gap-2.5 text-[#67825d]">
                <ShieldCheck className="mt-0.5 shrink-0" size={18} />
                <div>
                  <strong className="block text-sm font-bold text-[#34473a]">{props.authenticatorAlreadySet ? 'Verify your authenticator' : props.authCodeVisible ? 'Enter your authenticator code' : 'Scan the setup QR code'}</strong>
                  <span className="mt-1 block text-xs leading-relaxed text-[#89958a]">{props.authenticatorAlreadySet ? 'Enter the current code for this mobile account.' : props.authCodeVisible ? 'Enter the current six-digit code shown by your authenticator app.' : 'Scan this QR code with an authenticator app to add your account.'}</span>
                </div>
              </div>
              {props.authSetup && (
                <div className="ml-[27px] mr-[27px] mt-5 flex items-stretch gap-6 max-[640px]:mx-0 max-[640px]:flex-col max-[640px]:items-center">
                  <div className="grid h-[216px] w-[216px] shrink-0 place-items-center self-start rounded-[13px] border border-[#e4e9e1] bg-white p-3 shadow-[0_8px_20px_rgba(37,52,44,0.06)] max-[640px]:self-center">
                    <QRCodeSVG value={props.authSetup.otpauth_uri} size={192} level="M" includeMargin />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-3 max-[640px]:w-full">
                    <div className="flex w-full min-w-0 flex-col gap-2 rounded-lg border border-[#e5ebdf] bg-[#f2f6ee] p-3">
                      <span className="font-mono text-[9px] font-medium tracking-wide text-[#89958a]">CAN’T SCAN? ENTER THIS SETUP KEY</span>
                      <div className="flex min-w-0 items-center gap-2">
                        <code className="min-w-0 flex-1 break-all font-mono text-xs text-[#34473a]">{props.authSetup.secret}</code>
                        <button
                          className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-md border border-[#e1e8dc] bg-white text-[#61795b] hover:bg-[#f4f7f1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9c28f]"
                          aria-label={copied ? 'Setup key copied' : 'Copy setup key'}
                          title={copied ? 'Copied' : 'Copy setup key'}
                          onClick={() => void copyKey()}
                        >
                          {copied ? <Check size={14} /> : <Copy size={14} />}
                        </button>
                      </div>
                      <small className="text-[9px] text-[#909a91]">Keep this key private. Setup expires in about {Math.ceil(props.authSetup.expires_in / 60)} minutes.</small>
                    </div>
                    {!props.authCodeVisible && (
                      <button className="flex min-h-[42px] items-center justify-center gap-2 rounded-lg bg-[#293f37] px-4 text-xs font-semibold text-white hover:bg-[#385649] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9c28f] max-[640px]:w-full" onClick={() => props.setAuthCodeVisible(true)}>
                        I’ve scanned the QR code <span className="text-base text-[#d8f780]">→</span>
                      </button>
                    )}
                    <button className="h-10 px-1 text-[11px] text-[#77847a] hover:text-[#34473a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9c28f] disabled:cursor-not-allowed disabled:opacity-50" onClick={props.onCancel} disabled={props.busy}>Cancel</button>
                  </div>
                </div>
              )}
              {props.authCodeVisible && (
                <div className="ml-[27px] mt-4 flex flex-wrap items-end gap-3 max-[640px]:ml-0 max-[640px]:items-stretch">
                  <label className="flex min-w-0 flex-[0_1_180px] flex-col gap-2">
                    <span className="font-mono text-[10px] font-medium tracking-[1.1px] text-[#879188]">AUTHENTICATOR CODE</span>
                    <div className="flex h-12 items-center rounded-[9px] border border-[#e0e6dd] bg-[#fbfcfa] transition focus-within:border-[#9eb78a] focus-within:ring-[3px] focus-within:ring-[#eff4e9]">
                      <input
                        aria-label="Authenticator code"
                        className="h-full w-full min-w-0 bg-transparent px-3 text-center font-mono text-sm tracking-[4px] text-[#263830] outline-none placeholder:text-[#a0aaa0] disabled:cursor-not-allowed disabled:opacity-60"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={props.authCode}
                        onChange={(event) => props.setAuthCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                        onKeyDown={(event) => event.key === 'Enter' && props.onVerify()}
                        placeholder="000000"
                        disabled={props.busy}
                      />
                    </div>
                  </label>
                  <button
                    className="flex h-12 flex-1 items-center justify-center gap-2 rounded-[9px] bg-[#293f37] px-4 text-xs font-semibold text-white hover:bg-[#385649] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9c28f] disabled:cursor-not-allowed disabled:opacity-50 max-[640px]:basis-full"
                    onClick={props.onVerify}
                    disabled={props.busy || props.authCode.length !== 6}
                  >
                    {props.busy ? <LoaderCircle className="animate-spin" size={16} /> : <Check size={16} />}
                    Verify and connect
                  </button>
                </div>
              )}
              {!props.authSetup && (
                <button className="ml-[27px] mt-3 h-10 px-1 text-[11px] text-[#77847a] hover:text-[#34473a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9c28f] disabled:cursor-not-allowed disabled:opacity-50 max-[640px]:ml-0" onClick={props.onCancel} disabled={props.busy}>Cancel</button>
              )}
            </div>
          )}

          {props.progress && (
            <div className="ml-[52px] mt-4 max-[640px]:ml-0">
              <div className="mb-1.5 flex justify-between text-[10px] text-[#738078]"><span>{props.progress.label}</span><span>{props.progress.current} / {props.progress.total}</span></div>
              <div className="h-[3px] overflow-hidden rounded-full bg-[#edf0ea]">
                <div className="h-full rounded-full bg-[#85a96c] transition-[width]" style={{ width: `${props.progress.total ? props.progress.current / props.progress.total * 100 : 0}%` }} />
              </div>
            </div>
          )}

          {props.error && (
            <div className="ml-[52px] mt-4 flex items-start gap-2 rounded-lg border border-[#f2ddd7] bg-[#fff5f2] p-3 text-[11px] leading-relaxed text-[#994e3e] max-[640px]:ml-0">
              <CircleAlert className="mt-0.5 shrink-0" size={16} />
              <span className="min-w-0 flex-1">{props.error}</span>
              <button className="text-lg leading-none text-[#994e3e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9c28f]" onClick={() => props.setError('')} aria-label="Dismiss error">×</button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
