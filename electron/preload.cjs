const { contextBridge, ipcRenderer } = require('electron');

// Module-level map to track IPC listener wrappers for proper cleanup
const _openNewWrappers = new Map();

contextBridge.exposeInMainWorld('nova', {
  // Tab management
  tabs: {
    create: (tabId, url) => ipcRenderer.invoke('tabs:create', { tabId, url }),
    activate: (tabId) => ipcRenderer.invoke('tabs:activate', { tabId }),
    close: (tabId) => ipcRenderer.invoke('tabs:close', { tabId }),
    navigate: (tabId, url) => ipcRenderer.invoke('tabs:navigate', { tabId, url }),
    back: (tabId) => ipcRenderer.invoke('tabs:back', { tabId }),
    forward: (tabId) => ipcRenderer.invoke('tabs:forward', { tabId }),
    reload: (tabId) => ipcRenderer.invoke('tabs:reload', { tabId }),
    hardReload: (tabId) => ipcRenderer.invoke('tabs:hardReload', { tabId }),

    onTitle: (cb) => ipcRenderer.on('tabs:title', (_e, data) => cb(data)),
    onNav: (cb) => ipcRenderer.on('tabs:nav', (_e, data) => cb(data)),
    onFail: (cb) => ipcRenderer.on('tabs:fail', (_e, data) => cb(data)),
    onFavicon: (cb) => ipcRenderer.on('tabs:favicon', (_e, data) => cb(data)),
    onOpenNew: (cb) => {
      const wrapper = (_e, data) => cb(data);
      _openNewWrappers.set(cb, wrapper);
      ipcRenderer.on('tabs:openNew', wrapper);
    },
    offOpenNew: (cb) => {
      const wrapper = _openNewWrappers.get(cb);
      if (wrapper) {
        ipcRenderer.removeListener('tabs:openNew', wrapper);
        _openNewWrappers.delete(cb);
      }
    },

    offTitle: (cb) => ipcRenderer.removeListener('tabs:title', cb),
    offNav: (cb) => ipcRenderer.removeListener('tabs:nav', cb),
    offFavicon: (cb) => ipcRenderer.removeListener('tabs:favicon', cb),
  },

  // Layout
  layout: {
    setBounds: (bounds) => ipcRenderer.invoke('layout:setBounds', bounds),
    hideView: () => ipcRenderer.invoke('layout:hideView'),
    showView: () => ipcRenderer.invoke('layout:showView'),
  },

  // Privacy / Content blocking
  privacy: {
    getStats: () => ipcRenderer.invoke('privacy:getStats'),
    resetStats: () => ipcRenderer.invoke('privacy:resetStats'),
    setEnabled: (value) => ipcRenderer.invoke('privacy:setEnabled', { value }),
    disableForSite: (host) => ipcRenderer.invoke('privacy:disableForSite', { host }),
    enableForSite: (host) => ipcRenderer.invoke('privacy:enableForSite', { host }),
    getDisabledSites: () => ipcRenderer.invoke('privacy:getDisabledSites'),
    updateFilters: () => ipcRenderer.invoke('privacy:updateFilters'),
    getTabStats: (wcId) => ipcRenderer.invoke('privacy:getTabStats', { wcId }),
    onStats: (cb) => ipcRenderer.on('privacy:stats', (_e, data) => cb(data)),
    offStats: (cb) => ipcRenderer.removeListener('privacy:stats', cb),
    onTabStats: (cb) => ipcRenderer.on('privacy:tabStats', (_e, data) => cb(data)),
    offTabStats: (cb) => ipcRenderer.removeListener('privacy:tabStats', cb),
    onUpdateProgress: (cb) => ipcRenderer.on('privacy:updateProgress', (_e, d) => cb(d)),
    offUpdateProgress: (cb) => ipcRenderer.removeListener('privacy:updateProgress', cb),
  },

  // Session management
  session: {
    clearCookies: () => ipcRenderer.invoke('session:clearCookies'),
    clearCache:   () => ipcRenderer.invoke('session:clearCache'),
    getCookies:   (url) => ipcRenderer.invoke('session:getCookies', { url }),
  },

  // Downloads
  downloads: {
    showSaveDialog: (filename) => ipcRenderer.invoke('app:showSaveDialog', { filename }),
    onProgress: (cb) => ipcRenderer.on('download:progress', (_e, data) => cb(data)),
    onDone: (cb) => ipcRenderer.on('download:done', (_e, data) => cb(data)),
    offProgress: (cb) => ipcRenderer.removeListener('download:progress', cb),
    offDone: (cb) => ipcRenderer.removeListener('download:done', cb),
  },

  // Page utilities
  page: {
    openDevTools: (tabId) => ipcRenderer.invoke('page:openDevTools', { tabId }),
    viewSource:   (tabId) => ipcRenderer.invoke('page:viewSource',   { tabId }),
    screenshot:   (tabId) => ipcRenderer.invoke('page:screenshot',   { tabId }),
  },

  // Keyboard shortcuts
  shortcuts: {
    onNewTab:      (cb) => ipcRenderer.on('shortcut:newTab',      cb),
    onCloseTab:    (cb) => ipcRenderer.on('shortcut:closeTab',    cb),
    onReload:      (cb) => ipcRenderer.on('shortcut:reload',      cb),
    onHardReload:  (cb) => ipcRenderer.on('shortcut:hardReload',  cb),
    onFocusAddress:(cb) => ipcRenderer.on('shortcut:focusAddress',cb),
    onBack:        (cb) => ipcRenderer.on('shortcut:back',        cb),
    onForward:     (cb) => ipcRenderer.on('shortcut:forward',     cb),
    onHistory:     (cb) => ipcRenderer.on('shortcut:history',     cb),
    onBookmark:    (cb) => ipcRenderer.on('shortcut:bookmark',    cb),
    onDevTools:    (cb) => ipcRenderer.on('shortcut:devTools',    cb),
    onViewSource:  (cb) => ipcRenderer.on('shortcut:viewSource',  cb),
    onScreenshot:  (cb) => ipcRenderer.on('shortcut:screenshot',  cb),
  },

  // Window state
  window: {
    getState: () => ipcRenderer.invoke('window:getState'),
    onState: (cb) => ipcRenderer.on('window:state', (_e, data) => cb(data)),
  },

  // App
  app: {
    openExternal: (url) => ipcRenderer.invoke('app:openExternal', url),
    getVersion: () => ipcRenderer.invoke('app:getVersion'),
    checkUpdate: () => ipcRenderer.invoke('app:checkUpdate'),
  },

  // Settings Store
  settings: {
    getAll:    ()           => ipcRenderer.invoke('settings:getAll'),
    get:       (key)        => ipcRenderer.invoke('settings:get', key),
    set:       (key, value) => ipcRenderer.invoke('settings:set', key, value),
    setMany:   (updates)    => ipcRenderer.invoke('settings:setMany', updates),
    reset:     ()           => ipcRenderer.invoke('settings:reset'),
    setApiKey: (key)        => ipcRenderer.invoke('settings:setApiKey', key),
    hasApiKey: ()           => ipcRenderer.invoke('settings:hasApiKey'),
    getApiKey: ()           => ipcRenderer.invoke('settings:getApiKey'),
  },

  // Password Vault
  vault: {
    status:              ()           => ipcRenderer.invoke('vault:status'),
    create:              (masterPassword) => ipcRenderer.invoke('vault:create', { masterPassword }),
    unlock:              (masterPassword) => ipcRenderer.invoke('vault:unlock', { masterPassword }),
    unlockTouchID:       ()           => ipcRenderer.invoke('vault:unlockTouchID'),
    lock:                ()           => ipcRenderer.invoke('vault:lock'),
    getEntries:          ()           => ipcRenderer.invoke('vault:getEntries'),
    getPassword:         (id)         => ipcRenderer.invoke('vault:getPassword', { id }),
    saveEntry:           (entry)      => ipcRenderer.invoke('vault:saveEntry', entry),
    deleteEntry:         (id)         => ipcRenderer.invoke('vault:deleteEntry', { id }),
    generatePassword:    (length)     => ipcRenderer.invoke('vault:generatePassword', { length }),
    setupTOTP:           (id, secret) => ipcRenderer.invoke('vault:setupTOTP', { id, totpSecret: secret }),
    generateTOTPSecret:  ()           => ipcRenderer.invoke('vault:generateTOTPSecret'),
    getTOTPCode:         (id)         => ipcRenderer.invoke('vault:getTOTPCode', { id }),
    verifyTOTP:          (id, token)  => ipcRenderer.invoke('vault:verifyTOTP', { id, token }),
    changeMaster:        (cur, next)  => ipcRenderer.invoke('vault:changeMaster', { currentPassword: cur, newPassword: next }),
    // Events
    onLocked:               (cb) => ipcRenderer.on('vault:locked', cb),
    onSavePrompt:           (cb) => ipcRenderer.on('vault:savePrompt', (_e, d) => cb(d)),
    onPickAccount:          (cb) => ipcRenderer.on('vault:pickAccount', (_e, d) => cb(d)),
    onAutofillAvailable:    (cb) => ipcRenderer.on('vault:autofillAvailable', (_e, d) => cb(d)),
    offLocked:              (cb) => ipcRenderer.removeListener('vault:locked', cb),
    offSavePrompt:          (cb) => ipcRenderer.removeListener('vault:savePrompt', cb),
    offPickAccount:         (cb) => ipcRenderer.removeListener('vault:pickAccount', cb),
    offAutofillAvailable:   (cb) => ipcRenderer.removeListener('vault:autofillAvailable', cb),
    // Confirm save-prompt: sends token; main process retrieves stored password from pendingSavePrompts
    confirmSavePrompt: (token, username) => ipcRenderer.invoke('vault:confirmSavePrompt', { token, username }),
  },

  // Autofill — React UI sends only tabId + entryId; main process fetches password from vault
  autofill: {
    fill: (tabId, entryId) => ipcRenderer.invoke('autofill:fill', { tabId, entryId }),
  },
});

console.log('✅ NovaOS preload bridge ready (v2)');
