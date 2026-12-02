# LedgerConnect

LedgerConnect is a Windows desktop app that connects to an open TallyPrime company on this computer and syncs its data to LedgerConsole. The app displays connection status and sync progress; data is sent to LedgerConsole through its API.

## Requirements

- Windows 10 or 11
- Node.js 20 or newer
- Rust stable with the MSVC toolchain
- Microsoft C++ Build Tools and the Windows SDK
- WebView2 Runtime
- TallyPrime running with its XML/HTTP server enabled on port `9000`
- Access to the LedgerConsole API

## Configure the API

Set `VITE_API_BASE_URL` in `.env` to the LedgerConsole API origin. It defaults to `http://127.0.0.1:8080`. Create `.env` from the example if needed:

```powershell
Copy-Item .env.example .env
```

The business token is stored in Windows Credential Manager and restored when the app opens. It is not written to the app preferences file. The saved token is cleared when you sign out or when the API reports an expired session.

## Run in development

```powershell
npm install
npm run tauri:dev
```

The app opens in its own desktop window. Enter a valid 10-digit Indian mobile number (starting with 6–9); LedgerConnect adds the `+91` country code. Follow the authenticator setup or verification step; after verification, LedgerConnect contacts Tally locally at `127.0.0.1:9000`. The mobile number is sent to LedgerConsole for business authentication and saved in local app preferences; it is not sent to Tally.

`npm run dev` opens a browser preview only. Use `npm run tauri:dev` to run the Rust Tally connector.

## Build the Windows installer

```powershell
npm run tauri:build
```

The NSIS installer is created under `src-tauri/target/release/bundle/nsis/`.

## Automatic company sync

After authenticator verification and a successful connection, LedgerConnect restores the saved login, selected company, and sync interval on launch. It syncs the selected company on connection and selection, then repeats at the configured interval while the app is open and connected. Available intervals are 1, 5, 15, 30, 60, 120, and 180 minutes. **Disconnect** signs out, stops syncing, and disables reconnect-on-launch.

LedgerConnect reads the selected company's data from Tally and submits it to the LedgerConsole `POST /api/business/sync` endpoint with the in-memory business bearer token. Records are sent in batches within the API's size limits, grouped by Tally data type, and include stable company-scoped external IDs. After all batches complete, the connected screen calls `GET /api/business/sync/status` and displays the latest successful sync date and time. Sync API errors are shown in the app. The desktop app does not connect directly to a database.
