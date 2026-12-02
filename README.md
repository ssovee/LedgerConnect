# LedgerConnect

LedgerConnect is a Windows desktop app that connects to an open TallyPrime company on this computer, syncs company data to MongoDB, and displays the synced records.

## Requirements

- Windows 10 or 11
- Node.js 20 or newer
- Rust stable with the MSVC toolchain
- Microsoft C++ Build Tools and the Windows SDK
- WebView2 Runtime
- TallyPrime running with its XML/HTTP server enabled on port `9000`
- A reachable MongoDB deployment and database user

## Configure MongoDB

The app reads `MONGODB_URI` from `.env`. Create that file from the example and add your MongoDB connection URL:

```powershell
Copy-Item .env.example .env
notepad .env
```

Keep `.env` private. It is ignored by Git. `.env.example` intentionally contains no credentials. For a packaged app, place the private `.env` file beside the app executable (or in one of its parent folders).

The target database defaults to `LedgerConsole`.

Set `VITE_API_BASE_URL` in `.env` to the LedgerConsole API origin. It defaults to `http://127.0.0.1:8080`. When connecting, LedgerConnect displays a QR code for a new account’s authenticator setup URI, then asks for the current six-digit code. Existing accounts go directly to code verification. Tally connects after successful verification. The business token remains in memory for the current app session and is not written to preferences.

## Run in development

```powershell
npm install
npm run tauri:dev
```

The app opens in its own desktop window. Enter a mobile number in international format (for example `+14155552671`) and select **Connect to Tally**. Follow the authenticator setup or verification step; after verification, LedgerConnect contacts Tally locally at `127.0.0.1:9000`. The mobile number is sent to LedgerConsole for business authentication and saved in local app preferences; it is not sent to Tally or MongoDB.

`npm run dev` opens a browser preview only. Use `npm run tauri:dev` to run the Rust Tally connector.

## Build the Windows installer

```powershell
npm run tauri:build
```

The NSIS installer is created under `src-tauri/target/release/bundle/nsis/`.

## Automatic company sync

After authenticator verification and a successful connection, LedgerConnect restores the selected company and sync interval for the current app session. It syncs the selected company on connection and selection, then repeats at the configured interval while the app is open and connected. Sign in again after restarting the app; the business token is kept in memory only. Available intervals are 1, 5, 15, 30, 60, 120, and 180 minutes. **Disconnect** stops syncing and disables reconnect-on-launch.

Each company is stored in its own MongoDB collection named from the company name. The collection contains the company information and supported data categories: groups, ledgers, stock groups, stock categories, stock items, units, godowns, cost categories, cost centres, voucher types, and vouchers. Each stored record includes `companyName`, `companyGuid`, `category`, and `lastUpdatedAt`. A `_sync_metadata` document in the company collection includes the last sync timestamp and record counts. The `company_data` and `sync_status` collections also hold per-company sync summaries.

Records are upserted during sync. Records removed from Tally are not automatically deleted from MongoDB. The app reads the selected company's records back from its company collection for display. The **Last updated at** label shows its latest sync time.

The desktop app can read and display Tally data when MongoDB is not configured, but it will keep that data in memory only for the current app session.
