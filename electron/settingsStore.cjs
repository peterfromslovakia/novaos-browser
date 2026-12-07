'use strict';
const { app, ipcMain, safeStorage } = require('electron');
const fs   = require('node:fs');
const path = require('node:path');

let _mainWindow = null;
function isTrustedSender(event) {
  return _mainWindow && event.sender === _mainWindow.webContents;
}

// ── API key stored in system keychain via safeStorage ─────────────────────────
const API_KEY_PATH = () => path.join(app.getPath('userData'), 'nova-api-key.enc');

function loadApiKey() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return '';
    const enc = fs.readFileSync(API_KEY_PATH());
    return safeStorage.decryptString(enc);
  } catch {
    return '';
  }
}

function saveApiKey(key) {
  try {
    if (!safeStorage.isEncryptionAvailable()) return false;
    const enc = safeStorage.encryptString(key || '');
    fs.writeFileSync(API_KEY_PATH(), enc, { mode: 0o600 });
    try { fs.chmodSync(API_KEY_PATH(), 0o600); } catch {}
    return true;
  } catch {
    return false;
  }
}

// ── Settings (never includes aiApiKey) ───────────────────────────────────────
const DEFAULTS = {
  // General
  homepage:         'nova://home',
  startupBehavior:  'newTab',
  searchEngine:     'google',
  downloadPath:     '',
  askDownloadPath:  false,
  language:         'sk',

  // Home page display
  showQuickLinks: true,
  showWelcome:    true,

  // Quick links on home page
  quickLinks: [
    { id: '1', name: 'Google',    url: 'https://google.com',    icon: 'G' },
    { id: '2', name: 'YouTube',   url: 'https://youtube.com',   icon: 'Y' },
    { id: '3', name: 'GitHub',    url: 'https://github.com',    icon: 'G' },
    { id: '4', name: 'Wikipedia', url: 'https://wikipedia.org', icon: 'W' },
  ],

  // Appearance
  darkMode:         false,
  accentColor:      'blue',
  fontSize:         'medium',
  compactTabs:      true,

  // Privacy
  blockAds:         true,
  blockTrackers:    true,
  blockFingerprint: false,
  httpsOnly:        false,
  clearHistoryOnExit: false,
  cookieBehavior:   'standard',
  doNotTrack:       true,

  // Search
  searchSuggestions:    true,
  addressBarSuggestions: true,

  // Permissions (per-site stored separately; these are global defaults)
  defaultNotifications:  'ask',
  defaultLocation:       'ask',
  defaultCamera:         'ask',
  defaultMicrophone:     'ask',
  defaultScreenCapture:  'block', // screen sharing: block by default (high sensitivity)
  defaultPopups:        'block',

  // Network
  dnsOverHttps:     false,
  dnsProvider:      'cloudflare',
  customDnsUrl:     '',
  proxyEnabled:     false,
  proxyUrl:         '',

  // AI — aiApiKey is NOT here; it lives in safeStorage
  aiModel:          'claude-sonnet-4-5',
  aiPrivateMode:    true,
  aiContextWindow:  'page',

  // Filter lists
  filterLists: [
    { id: 'easylist',       name: 'EasyList',                    url: 'https://easylist.to/easylist/easylist.txt',                                                           enabled: true,  builtin: true },
    { id: 'easyprivacy',    name: 'EasyPrivacy',                 url: 'https://easylist.to/easylist/easyprivacy.txt',                                                        enabled: true,  builtin: true },
    { id: 'ublock-filters', name: 'uBlock Origin filters',       url: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters.txt',                  enabled: true,  builtin: true },
    { id: 'ublock-privacy', name: 'uBlock Origin Privacy',       url: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/privacy.txt',                  enabled: true,  builtin: true },
    { id: 'ublock-unbreak', name: 'uBlock Origin Unbreak',       url: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/unbreak.txt',                  enabled: true,  builtin: true },
    { id: 'ublock-badware', name: 'uBlock Origin Badware',       url: 'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/badware.txt',                  enabled: true,  builtin: true },
    { id: 'adguard-track',  name: 'AdGuard Tracking Protection', url: 'https://filters.adtidy.org/extension/ublock/filters/3.txt',                                          enabled: true,  builtin: true },
    { id: 'fanboy-social',  name: 'Fanboy Social Blocking',      url: 'https://easylist.to/easylist/fanboy-social.txt',                                                     enabled: true,  builtin: true },
    { id: 'adguard-annoy',  name: 'AdGuard Annoyances',          url: 'https://filters.adtidy.org/extension/ublock/filters/14.txt',                                         enabled: true,  builtin: true },
    { id: 'czsk',           name: 'EasyList Czech & Slovak',     url: 'https://raw.githubusercontent.com/tomasko126/easylistczechandslovak/master/filters.txt',             enabled: true,  builtin: true },
  ],
};

// Keys that must never appear in IPC responses
const SENSITIVE_KEYS = new Set(['aiApiKey']);

function stripSensitive(obj) {
  const out = { ...obj };
  for (const k of SENSITIVE_KEYS) delete out[k];
  return out;
}

let settings = { ...DEFAULTS };

function settingsPath() {
  return path.join(app.getPath('userData'), 'nova-settings.json');
}

function load() {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8');
    const loaded = JSON.parse(raw);
    // Migrate legacy plain-text aiApiKey → safeStorage, then drop it from JSON
    if (loaded.aiApiKey) {
      saveApiKey(loaded.aiApiKey);
      delete loaded.aiApiKey;
      fs.writeFileSync(settingsPath(), JSON.stringify(loaded, null, 2), { encoding: 'utf8', mode: 0o600 });
    }
    settings = { ...DEFAULTS, ...stripSensitive(loaded) };
  } catch {
    settings = { ...DEFAULTS };
  }
}

function save() {
  try {
    const p = settingsPath();
    // Never persist sensitive keys
    fs.writeFileSync(p, JSON.stringify(stripSensitive(settings), null, 2), { encoding: 'utf8', mode: 0o600 });
    try { fs.chmodSync(p, 0o600); } catch {}
  } catch (e) {
    console.error('⚠️ Settings save error:', e.message);
  }
}

const changeListeners = [];
function onChange(key) {
  changeListeners.forEach(fn => { try { fn(key, settings[key]); } catch {} });
}

function onSettingChange(fn) {
  changeListeners.push(fn);
}

function setup(win) {
  _mainWindow = win || null;
  load();

  ipcMain.handle('settings:getAll', (event) => {
    if (!isTrustedSender(event)) return {};
    return stripSensitive({ ...settings });
  });

  ipcMain.handle('settings:get', (event, key) => {
    if (!isTrustedSender(event)) return undefined;
    if (SENSITIVE_KEYS.has(key)) return undefined;
    return settings[key];
  });

  ipcMain.handle('settings:set', (event, key, val) => {
    if (!isTrustedSender(event)) return { ok: false };
    if (SENSITIVE_KEYS.has(key)) return { ok: false, error: 'Use settings:setApiKey for the API key' };
    settings[key] = val; save(); onChange(key); return { ok: true };
  });

  ipcMain.handle('settings:setMany', (event, updates) => {
    if (!isTrustedSender(event)) return { ok: false };
    const safe = stripSensitive(updates);
    Object.assign(settings, safe); save(); Object.keys(safe).forEach(onChange); return { ok: true };
  });

  ipcMain.handle('settings:reset', (event) => {
    if (!isTrustedSender(event)) return { ok: false };
    settings = { ...DEFAULTS }; save(); return { ok: true };
  });

  // API key — stored in system keychain
  ipcMain.handle('settings:setApiKey', (event, key) => {
    if (!isTrustedSender(event)) return { ok: false };
    const ok = saveApiKey(key);
    return { ok };
  });

  ipcMain.handle('settings:hasApiKey', (event) => {
    if (!isTrustedSender(event)) return false;
    return loadApiKey().length > 0;
  });

  // Expose key to trusted renderer (renderer makes API calls directly via SDK)
  ipcMain.handle('settings:getApiKey', (event) => {
    if (!isTrustedSender(event)) return '';
    return loadApiKey();
  });

  console.log('✅ NovaOS Settings Store initialized');
}

module.exports = {
  setup,
  get: (k) => SENSITIVE_KEYS.has(k) ? undefined : settings[k],
  getAll: () => stripSensitive({ ...settings }),
  getApiKey: loadApiKey,
  onSettingChange,
};
