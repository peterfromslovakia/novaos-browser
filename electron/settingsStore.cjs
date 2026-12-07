'use strict';
const { app, ipcMain } = require('electron');

let _mainWindow = null;
function isTrustedSender(event) {
  return _mainWindow && event.sender === _mainWindow.webContents;
}
const fs   = require('node:fs');
const path = require('node:path');

const DEFAULTS = {
  // General
  homepage:         'nova://home',
  startupBehavior:  'newTab',       // 'newTab' | 'homepage' | 'lastSession'
  searchEngine:     'google',       // 'google' | 'bing' | 'duckduckgo' | 'ecosia' | 'startpage'
  downloadPath:     '',             // '' = default Downloads folder
  askDownloadPath:  false,
  language:         'sk',

  // Quick links on home page
  quickLinks: [
    { id: '1', name: 'Google',    url: 'https://google.com',    icon: 'G' },
    { id: '2', name: 'YouTube',   url: 'https://youtube.com',   icon: 'Y' },
    { id: '3', name: 'GitHub',    url: 'https://github.com',    icon: 'G' },
    { id: '4', name: 'Wikipedia', url: 'https://wikipedia.org', icon: 'W' },
  ],

  // Appearance
  darkMode:         false,
  accentColor:      'blue',         // 'blue' | 'purple' | 'green' | 'red' | 'orange'
  fontSize:         'medium',       // 'small' | 'medium' | 'large'
  compactTabs:      true,

  // Privacy
  blockAds:         true,
  blockTrackers:    true,
  blockFingerprint: false,
  httpsOnly:        false,
  clearHistoryOnExit: false,
  cookieBehavior:   'standard',     // 'standard' | 'strict' | 'custom'
  doNotTrack:       true,

  // Search
  searchSuggestions:    true,
  addressBarSuggestions: true,

  // Permissions (per-site stored separately; these are global defaults)
  defaultNotifications: 'ask',      // 'allow' | 'block' | 'ask'
  defaultLocation:      'ask',
  defaultCamera:        'ask',
  defaultMicrophone:    'ask',
  defaultPopups:        'block',

  // Network
  dnsOverHttps:     false,
  dnsProvider:      'cloudflare',   // 'cloudflare' | 'google' | 'quad9' | 'custom'
  customDnsUrl:     '',
  proxyEnabled:     false,
  proxyUrl:         '',

  // AI
  aiModel:          'claude-sonnet-4-5',
  aiApiKey:         '',
  aiPrivateMode:    true,
  aiContextWindow:  'page',         // 'page' | 'session' | 'none'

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

let settings = { ...DEFAULTS };

function settingsPath() {
  return path.join(app.getPath('userData'), 'nova-settings.json');
}

function load() {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf8');
    settings = { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    settings = { ...DEFAULTS };
  }
}

function save() {
  try {
    const p = settingsPath();
    fs.writeFileSync(p, JSON.stringify(settings, null, 2), { encoding: 'utf8', mode: 0o600 });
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

  ipcMain.handle('settings:getAll',  (event)            => {
    if (!isTrustedSender(event)) return {};
    return { ...settings };
  });
  ipcMain.handle('settings:get',     (event, key)       => isTrustedSender(event) ? settings[key] : undefined);
  ipcMain.handle('settings:set',     (event, key, val)  => {
    if (!isTrustedSender(event)) return { ok: false };
    settings[key] = val; save(); onChange(key); return { ok: true };
  });
  ipcMain.handle('settings:setMany', (event, updates)   => {
    if (!isTrustedSender(event)) return { ok: false };
    Object.assign(settings, updates); save(); Object.keys(updates).forEach(onChange); return { ok: true };
  });
  ipcMain.handle('settings:reset',   (event)            => {
    if (!isTrustedSender(event)) return { ok: false };
    settings = { ...DEFAULTS }; save(); return { ok: true };
  });

  console.log('✅ NovaOS Settings Store initialized');
}

module.exports = { setup, get: (k) => settings[k], getAll: () => ({ ...settings }), onSettingChange };
