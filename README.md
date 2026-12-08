# NovaOS Browser

[![CI](https://github.com/peterfromslovakia/novaos-browser/actions/workflows/ci.yml/badge.svg)](https://github.com/peterfromslovakia/novaos-browser/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/peterfromslovakia/novaos-browser)](https://github.com/peterfromslovakia/novaos-browser/releases/latest)
[![Electron](https://img.shields.io/badge/Electron-39-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Platform](https://img.shields.io/badge/platform-macOS-lightgrey?logo=apple)](https://www.apple.com/macos/)
[![Node](https://img.shields.io/badge/node-22%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)

---

🇸🇰 [Slovensky](#novaos-browser-sk) | 🇬🇧 English below

---

macOS desktop browser built with Electron and React. Liquid Glass UI, tab isolation, ad blocking, local password vault, Claude AI sidebar.

![NovaOS Browser](assets/screenshot.png)

## Download

**[Latest release →](https://github.com/peterfromslovakia/novaos-browser/releases/latest)**

macOS arm64 (Apple Silicon). After install, first launch: **right-click → Open** (macOS Gatekeeper warning for unsigned apps).

Or remove the quarantine flag in Terminal:
```bash
xattr -dr com.apple.quarantine "/Applications/NovaOS Browser.app"
```

## Features

- **Tabs** — each tab runs in its own `BrowserView` with `sandbox: true` and `contextIsolation: true`
- **Ad & tracker blocking** — EasyList, EasyPrivacy, uBlock Origin, AdGuard, CZ/SK filter lists
- **Password vault** — AES-256-GCM, Argon2id key derivation, Touch ID, TOTP
- **Autofill** — two-step: BrowserView signals → user confirms in UI → credentials sent
- **Claude AI sidebar** — page Q&A, summarization; bring your own API key
- **DNS-over-HTTPS** — Cloudflare, Google, Quad9 or custom
- **Multilanguage UI** — Slovak, English, Czech, German
- **Permissions** — per-origin decisions with session memory; screen sharing blocked by default
- **Cookie strict mode** — strips third-party Cookie/Set-Cookie headers at network layer
- **HTTPS-only** — redirects HTTP → HTTPS with fallback dialog on failure
- **History, bookmarks, downloads** — all local, nothing leaves the machine

## Security

- IPC handlers check `event.sender === mainWindow.webContents` on every call
- Vault file never decrypted without master password; API key in OS keychain (`safeStorage`)
- Autofill: BrowserView receives filled values only after explicit user confirmation; never touches vault directly
- `setPermissionCheckHandler` + `setPermissionRequestHandler` as dual permission gates
- Preload scripts expose a narrow `contextBridge` API only

## Requirements

- macOS 12+ (Monterey or later)
- Node.js 22+
- npm 10+

> Windows and Linux are not supported.

## Install

```bash
git clone https://github.com/peterfromslovakia/novaos-browser.git
cd novaos-browser
npm install
```

## Dev

```bash
npm run dev        # Vite + Electron with hot reload
npx tsc --noEmit   # type check
```

## Build

```bash
npm run build      # Vite production build → dist/
npm run dist       # Vite + electron-builder + ad-hoc codesign + DMG
```

Releases are built automatically by GitHub Actions on every `v*` tag push.

## Config

Settings file: `~/Library/Application Support/NovaOS Browser/nova-settings.json`

API key: stored in macOS Keychain via `safeStorage`, not in the settings file.

## Known limitations

| | |
|---|---|
| Canvas/WebGL fingerprint | Not blocked — only UA Client Hints headers are stripped |
| Cookie strict mode | Doesn't purge cookies set before the mode was enabled |
| clearHistoryOnExit | Depends on a 2s IPC round-trip to renderer; may not clear if renderer is unresponsive |
| Screen sharing (getUserMedia/chromeMediaSource) | Blocked at permission level; `setDisplayMediaRequestHandler` may not intercept this path |
| Code signing | Ad-hoc signed only; not notarized — first launch requires right-click → Open |
| Reader mode | Not implemented |

## Contributing

1. `npx tsc --noEmit` and `npm run build` must pass before a PR
2. Don't commit `node_modules/`, `dist/`, vault files, API keys, or `.env` files
3. Changes to IPC, vault, autofill, or permission handlers — mention it in the PR description

## Security reporting

Don't open a public issue for security bugs. The sensitive areas are:

- `electron/main.cjs` — IPC `isTrustedSender` guards
- `electron/passwordManager.cjs` — vault encryption and key derivation
- Autofill relay: preload → main → React → preload
- Permission handlers: `setPermissionCheckHandler`, `setPermissionRequestHandler`, `setDisplayMediaRequestHandler`

---

# NovaOS Browser <a name="novaos-browser-sk"></a>

[![CI](https://github.com/peterfromslovakia/novaos-browser/actions/workflows/ci.yml/badge.svg)](https://github.com/peterfromslovakia/novaos-browser/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/peterfromslovakia/novaos-browser)](https://github.com/peterfromslovakia/novaos-browser/releases/latest)
[![Electron](https://img.shields.io/badge/Electron-39-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Platform](https://img.shields.io/badge/platform-macOS-lightgrey?logo=apple)](https://www.apple.com/macos/)
[![Node](https://img.shields.io/badge/node-22%2B-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)

macOS desktopový prehliadač na báze Electron a React. Liquid Glass UI, izolácia tabov, blokovanie reklám, lokálny trezor hesiel, Claude AI sidebar.

![NovaOS Browser](assets/screenshot.png)

## Stiahnutie

**[Najnovší release →](https://github.com/peterfromslovakia/novaos-browser/releases/latest)**

macOS arm64 (Apple Silicon). Pri prvom spustení: **pravý klik → Otvoriť** (macOS Gatekeeper upozornenie pre nepodpísané apky).

Alebo odstraň quarantine flag v Terminali:
```bash
xattr -dr com.apple.quarantine "/Applications/NovaOS Browser.app"
```

## Funkcie

- **Taby** — každý tab beží vo vlastnom `BrowserView` so `sandbox: true` a `contextIsolation: true`
- **Blokovanie reklám a trackerov** — EasyList, EasyPrivacy, uBlock Origin, AdGuard, CZ/SK zoznamy
- **Trezor hesiel** — AES-256-GCM, Argon2id odvodenie kľúča, Touch ID, TOTP
- **Autofill** — dvojkrokový: BrowserView signalizuje → používateľ potvrdí v UI → poverenia odoslané
- **Claude AI sidebar** — Q&A na stránke, sumarizácia; vlastný API kľúč
- **DNS-over-HTTPS** — Cloudflare, Google, Quad9 alebo vlastný resolver
- **Viacjazyčné UI** — Slovenčina, Angličtina, Čeština, Nemčina
- **Oprávnenia** — rozhodnutia per-origin so session pamäťou; zdieľanie obrazovky blokované predvolene
- **Strict cookies** — odstraňuje Cookie/Set-Cookie hlavičky tretích strán na sieťovej vrstve
- **Len HTTPS** — presmeruje HTTP → HTTPS s dialógom zálohy pri zlyhaní
- **História, záložky, stiahnutia** — všetko lokálne, nič neopúšťa zariadenie

## Bezpečnosť

- IPC handlery overujú `event.sender === mainWindow.webContents` pri každom volaní
- Vault sa nikdy nedešifruje bez hlavného hesla; API kľúč v OS Keychain (`safeStorage`)
- Autofill: BrowserView dostane vyplnené hodnoty až po explicitnom potvrdení; nikdy sa nedotýka vaultu
- Dvojitá brána oprávnení: `setPermissionCheckHandler` + `setPermissionRequestHandler`
- Preload skripty sprístupňujú len úzke `contextBridge` API

## Požiadavky

- macOS 12+ (Monterey alebo novší)
- Node.js 22+
- npm 10+

> Windows a Linux nie sú podporované.

## Inštalácia

```bash
git clone https://github.com/peterfromslovakia/novaos-browser.git
cd novaos-browser
npm install
```

## Vývoj

```bash
npm run dev        # Vite + Electron s hot reload
npx tsc --noEmit   # typová kontrola
```

## Build

```bash
npm run build      # Vite produkčný build → dist/
npm run dist       # Vite + electron-builder + ad-hoc codesign + DMG
```

Releases sa buildujú automaticky cez GitHub Actions pri každom `v*` tagu.

## Konfigurácia

Nastavenia: `~/Library/Application Support/NovaOS Browser/nova-settings.json`

API kľúč: uložený v macOS Keychain cez `safeStorage`, nie v súbore nastavení.

## Známe obmedzenia

| | |
|---|---|
| Canvas/WebGL fingerprint | Nie je blokovaný — stripujú sa len hlavičky UA Client Hints |
| Strict cookies | Neodstraňuje cookies nastavené pred zapnutím módu |
| clearHistoryOnExit | Závisí od 2s IPC round-tripu na renderer; nemusí vymazať pri neodpovedajúcom rendereri |
| Zdieľanie obrazovky (getUserMedia/chromeMediaSource) | Blokované na úrovni oprávnení; `setDisplayMediaRequestHandler` nemusí zachytiť túto cestu |
| Podpisovanie kódu | Len ad-hoc podpis; bez notarizácie — prvé spustenie vyžaduje pravý klik → Otvoriť |
| Čitateľský mód | Nie je implementovaný |

## Prispievanie

1. `npx tsc --noEmit` a `npm run build` musia prejsť pred PR
2. Necommituj `node_modules/`, `dist/`, vault súbory, API kľúče ani `.env` súbory
3. Zmeny v IPC, vault, autofill alebo permission handleroch — spomeň to v popise PR

## Hlásenie bezpečnostných chýb

Neotvárať verejný issue pre bezpečnostné chyby. Citlivé miesta:

- `electron/main.cjs` — IPC `isTrustedSender` stráže
- `electron/passwordManager.cjs` — šifrovanie vaultu a odvodenie kľúča
- Autofill reťazec: preload → main → React → preload
- Permission handlery: `setPermissionCheckHandler`, `setPermissionRequestHandler`, `setDisplayMediaRequestHandler`
