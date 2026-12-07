# NovaOS Browser

A privacy-first macOS desktop browser built with Electron + React, featuring a Liquid Glass UI, built-in ad blocking, a local password vault, and an AI assistant powered by Claude.

## Features

- **Liquid Glass UI** — macOS-native look and feel with blur, transparency and smooth animations
- **Multi-tab BrowserView** — each tab runs in its own sandboxed `BrowserView` with process isolation
- **Ad & tracker blocking** — powered by the same filter engine as Brave / uBlock Origin (EasyList, EasyPrivacy, uBlock filters, AdGuard, CZ/SK lists)
- **Password vault** — AES-256-GCM encrypted vault, Argon2id key derivation, Touch ID unlock, TOTP support
- **Autofill** — secure two-stage autofill: BrowserView detects login forms and signals main process; user confirms in the UI before credentials are sent
- **AI assistant** — Claude AI sidebar for page summarization, Q&A, and research (bring your own API key)
- **DNS-over-HTTPS** — optional DoH via Cloudflare, Google, Quad9 or custom resolver
- **History, bookmarks, downloads** — all stored locally

## Security model

- All BrowserViews run with `sandbox: true` and `contextIsolation: true`
- Preload scripts communicate only via a narrow `contextBridge` API; they cannot access the vault directly
- Autofill credentials are issued **only after explicit user confirmation** in the React UI; the BrowserView receives filled values but never touches the vault
- API key is stored encrypted in the OS keychain via `safeStorage` (macOS Keychain, Windows DPAPI, Linux libsecret)
- IPC handlers validate `event.sender` against `mainWindow.webContents` before processing any request
- `setPermissionCheckHandler` and `setPermissionRequestHandler` enforce per-origin permission decisions with session-scoped memory
- Cookie strict mode strips third-party `Cookie` and `Set-Cookie` headers via `webRequest` interception

## Requirements

- **macOS 12+** (Monterey or later)
- **Node.js 20+**
- **npm 10+**

> Windows and Linux are not supported. The password vault uses macOS `safeStorage` for API key encryption, and the UI is designed for macOS visual conventions.

## Setup

```bash
git clone <repo-url>
cd novaos-browser
npm install
```

## Development

```bash
npm run dev        # start Vite dev server + Electron (hot reload)
```

## Build

```bash
npm run build      # production Vite build → dist/
npm run dist       # package as .dmg (requires Electron Builder)
```

## TypeScript check

```bash
npx tsc --noEmit   # type-check without emitting files
```

## Configuration

On first launch, NovaOS creates:

- **Settings:** `~/Library/Application Support/NovaOS Browser/nova-settings.json`
- **Vault:** `~/Library/Application Support/NovaOS Browser/nova-vault.enc` _(if created)_
- **API key:** macOS Keychain via `safeStorage` _(not in the settings file)_

The API key is **not** stored in the settings file — it is encrypted in the macOS Keychain and can be set in the AI settings panel.

## Privacy

- No telemetry, no crash reporting, no analytics
- Browsing history is stored locally only
- The password vault file (`nova-vault.enc`) is encrypted at rest; without the master password it cannot be decrypted

## Known limitations

| Area | Limitation |
|---|---|
| **Canvas/WebGL fingerprint** | Fingerprint protection only strips UA Client Hints headers. Canvas and WebGL entropy are not currently blocked. |
| **Cookie strict mode** | Strips third-party Cookie/Set-Cookie headers via webRequest. Does not purge cookies set before the mode was enabled. HTTPS-only sites with `SameSite=None; Secure` cookies require an HTTPS test to verify full blocking. |
| **clearHistoryOnExit** | History clearing depends on a 2-second IPC round-trip to the renderer. If the renderer is unresponsive, `nova_history_v1` in localStorage may not be cleared. Session storage and cookies are cleared synchronously via `session.clearStorageData`. |
| **Screen sharing (getUserMedia/chromeMediaSource)** | The legacy `getUserMedia` path with `chromeMediaSource` constraints also goes through the `display-capture` permission but docs do not confirm that `setDisplayMediaRequestHandler` intercepts it. Blocking is enforced at the permission check level as defense-in-depth. |
| **Windows / Linux** | Not supported. macOS-only. |
| **Reader mode** | Not yet implemented. |
| **Code signing / notarization** | Development builds are unsigned. For distribution, Apple Developer credentials and notarization setup are required before the app can be opened without Gatekeeper warnings. |

## Contributing

1. Fork the repo and create a feature branch.
2. Run `npx tsc --noEmit` and `npm run build` before submitting — the CI workflow checks both.
3. Keep commits focused; the commit message style is `type: short description` (e.g., `fix:`, `feat:`, `docs:`).
4. Do **not** commit secrets, API keys, `node_modules/`, `dist/`, or vault files — these are in `.gitignore`.
5. Security-sensitive changes (IPC, vault, permissions, autofill) deserve extra review — mention this in the PR description.

## Security reporting

If you find a security vulnerability, please **do not open a public issue**. Instead, describe the issue privately so it can be addressed before disclosure.

The highest-risk areas are:
- IPC message validation (`electron/main.cjs` — `isTrustedSender` guards)
- Vault encryption and key derivation (`electron/passwordManager.cjs`)
- Autofill credential relay (preload → main → React → preload chain)
- Permission handlers (`setPermissionCheckHandler`, `setPermissionRequestHandler`, `setDisplayMediaRequestHandler`)
