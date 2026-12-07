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

## Requirements

- macOS 12+ (Monterey or later recommended)
- Node.js 20+
- npm 10+

## Setup

```bash
npm install
```

## Development

```bash
npm run dev        # start Vite dev server + Electron
```

## Build

```bash
npm run build      # production build
npm run dist       # package as .dmg
```

## Configuration

On first launch, NovaOS creates `~/Library/Application Support/novaos-browser/nova-settings.json` for preferences. The API key is **not** stored there — it is encrypted in the macOS Keychain and can be set in the AI settings panel.

## Privacy

- No telemetry, no crash reporting, no analytics
- Browsing history is stored locally only
- The password vault file (`nova-vault.enc`) is encrypted at rest; without the master password it cannot be decrypted
