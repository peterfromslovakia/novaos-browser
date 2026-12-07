const { app, BrowserWindow, BrowserView, ipcMain, shell, session, globalShortcut, dialog, Menu, clipboard, nativeImage } = require("electron");
const path = require("path");
const contentBlocker = require("./contentBlocker.cjs");
const passwordManager = require("./passwordManager.cjs");
const settingsStore   = require("./settingsStore.cjs");

console.log("✅ NovaOS main.cjs LOADED (BrowserView Tabs) -", new Date().toISOString());

// ── Trusted sender guard ──────────────────────────────────────────────────────
function isTrustedSender(event) {
  return mainWindow && event.sender === mainWindow.webContents;
}

// ── URL scheme validation — parse with URL constructor, allow only http/https ──
function isAllowedWebUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (url === 'nova://home') return true;
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch { return false; }
}

// Extract hostname from a URL string; returns '' on error
function hostnameOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

const DOH_PROVIDERS = {
  cloudflare: ['https://1.1.1.1/dns-query', 'https://1.0.0.1/dns-query'],
  google:     ['https://8.8.8.8/dns-query',  'https://8.8.4.4/dns-query'],
  quad9:      ['https://9.9.9.9/dns-query',  'https://149.112.112.112/dns-query'],
  adguard:    ['https://94.140.14.14/dns-query'],
};

function applyDnsSettings() {
  try {
    const enabled  = settingsStore.get('dnsOverHttps');
    const provider = settingsStore.get('dnsProvider') || 'cloudflare';
    if (enabled) {
      const servers = DOH_PROVIDERS[provider] || DOH_PROVIDERS.cloudflare;
      app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: servers });
      console.log(`✅ NovaOS DoH: enabled (${provider}) →`, servers[0]);
    } else {
      app.configureHostResolver({ secureDnsMode: 'off' });
      console.log('ℹ️ NovaOS DoH: disabled');
    }
  } catch (e) {
    console.warn('⚠️ NovaOS DoH: configureHostResolver failed:', e.message);
  }
}

const isDev = !app.isPackaged;
const DEV_URL = process.env.VITE_DEV_SERVER_URL || "http://localhost:3000";

let mainWindow = null;

/** TAB STATE (main process) */
const views = new Map(); // tabId -> BrowserView
let activeTabId = null;

// Pending autofill fill confirmations: tabId → { domain, confirmedAt, entryIds }
// All values are authoritative (set by main process from vault, not from renderer)
const pendingAutofillFills = new Map();

// Pending save-prompt credentials: token → { domain, url, username, password, title, expiresAt }
// Password is held in main process; React UI only receives the token
const pendingSavePrompts = new Map();

let _cachedUA = null;
function getUserAgent() {
  if (_cachedUA) return _cachedUA;
  try {
    // Použijeme skutočný UA Electron/Chromium, len zmeníme platformu na macOS.
    // Tým sa Sec-CH-UA a UA zhodujú → Google nevidí nesúlad.
    const { session: s } = require('electron');
    const real = s.defaultSession.getUserAgent();
    // Remove Electron/NovaOS identifiers — dead giveaway for bot detection
    _cachedUA = real
      .replace(/Windows NT [0-9.]+; Win64; x64/g, 'Macintosh; Intel Mac OS X 10_15_7')
      .replace(/Linux(?:; Android [^)]+)?/g, 'Macintosh; Intel Mac OS X 10_15_7')
      .replace(/\s*NovaOSBrowser\/[\d.]+\s*/g, ' ')
      .replace(/\s*Electron\/[\d.]+\s*/g, ' ')
      .replace(/  +/g, ' ')
      .trim();
    console.log('🌐 UA:', _cachedUA);
  } catch {
    _cachedUA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  }
  return _cachedUA;
}

function getContentBounds() {
  // Renderer nám posiela layout cez IPC (kde je panel + obsah)
  // Keď ešte nie je – dáme safe default.
  return { x: 20, y: 140, width: 1340, height: 650 };
}

let lastBounds = getContentBounds();
let lastGlobalOpenTime = 0; // global cooldown for window.open across all tabs
const homeTabs = new Set(); // tabs showing nova://home (BrowserView should be hidden)

function setViewBounds(view) {
  if (!mainWindow || !view) return;
  const b = lastBounds || getContentBounds();
  view.setBounds(b);
  view.setAutoResize({ width: true, height: true });
}

function detachAllViews() {
  if (!mainWindow) return;
  for (const [, v] of views) {
    try {
      if (mainWindow.getBrowserView() === v) mainWindow.setBrowserView(null);
    } catch {}
  }
}

function attachActiveView() {
  if (!mainWindow) return;

  detachAllViews();

  if (!activeTabId) return;
  const v = views.get(activeTabId);
  if (!v) return;

  mainWindow.setBrowserView(v);
  setViewBounds(v);
}

function createOrGetView(tabId) {
  let view = views.get(tabId);
  if (view) return view;

  view = new BrowserView({
    webPreferences: {
      // izolácia renderer/main
      contextIsolation: true,
      sandbox: true,
      // session rozdelenie per app (persist)
      partition: "persist:nova",
      // bezpečné defaulty
      nodeIntegration: false,
      javascript: true,
    },
  });

  views.set(tabId, view);

  // --- view events -> posielame do rendereru (React UI) ---
  const wc = view.webContents;
  wc.setUserAgent(getUserAgent());

  // Attach cosmetic CSS injection + network blocking to this view
  contentBlocker.attachToView(wc, tabId);

  wc.on("page-title-updated", (e, title) => {
    if (!title) return;
    mainWindow?.webContents.send("tabs:title", { tabId, title });
  });

  const emitNav = () => {
    try {
      mainWindow?.webContents.send("tabs:nav", {
        tabId,
        url: wc.getURL(),
        canGoBack: wc.navigationHistory.canGoBack(),
        canGoForward: wc.navigationHistory.canGoForward(),
        isLoading: wc.isLoading(),
        wcId: wc.id,
      });
    } catch {}
  };

  wc.on("did-start-loading", emitNav);
  wc.on("did-stop-loading", emitNav);
  wc.on("did-navigate", emitNav);
  wc.on("did-navigate-in-page", emitNav);

  // Clear pending autofill confirmation when page navigates away
  wc.on("did-navigate", () => { pendingAutofillFills.delete(tabId); });
  wc.on("did-navigate-in-page", () => { pendingAutofillFills.delete(tabId); });

  wc.on("did-fail-load", async (e, errorCode, errorDescription, validatedURL) => {
    mainWindow?.webContents.send("tabs:fail", {
      tabId,
      url: validatedURL || wc.getURL(),
      errorCode,
      errorDescription,
    });

    // HTTPS-only fallback: if this was our http→https redirect and the HTTPS load failed,
    // offer HTTP only after explicit user confirmation.
    // Skip ERR_ABORTED (-3) — user cancelled; skip if wcId not tracked.
    if (settingsStore.get('httpsOnly') && errorCode !== -3 && validatedURL?.startsWith('https://')) {
      try {
        const originalHttp = contentBlocker.consumeHttpsOnlyRedirect(wc.id, validatedURL);
        if (originalHttp) {
          if (!mainWindow) return;
          const { hostname } = new URL(validatedURL);
          const { response } = await dialog.showMessageBox(mainWindow, {
            type: 'warning',
            buttons: ['Pokračovať na HTTP', 'Zrušiť'],
            defaultId: 1,
            cancelId: 1,
            title: 'HTTPS nie je dostupné',
            message: `${hostname} nepodporuje HTTPS`,
            detail: 'Pokračovanie na HTTP nie je šifrované. Tvoje dáta môžu byť viditeľné tretím stranám.',
          });
          if (response === 0) wc.loadURL(originalHttp);
        }
      } catch {}
    }
  });

  // Favicon updates
  wc.on("page-favicon-updated", (_e, favicons) => {
    if (favicons?.[0]) {
      mainWindow?.webContents.send("tabs:favicon", { tabId, favicon: favicons[0] });
    }
  });

  // Download handler
  wc.session.on("will-download", (_e, item) => {
    item.on("updated", (_e2, state) => {
      mainWindow?.webContents.send("download:progress", {
        url: item.getURL(),
        filename: item.getFilename(),
        received: item.getReceivedBytes(),
        total: item.getTotalBytes(),
        state,
      });
    });
    item.once("done", (_e2, state) => {
      mainWindow?.webContents.send("download:done", {
        url: item.getURL(),
        filename: item.getFilename(),
        path: item.getSavePath(),
        state,
      });
    });
  });

  // New window → open in new tab (http/https only, global 800ms cooldown)
  wc.setWindowOpenHandler(({ url }) => {
    if (!isAllowedWebUrl(url)) return { action: "deny" };
    const now = Date.now();
    if (now - lastGlobalOpenTime < 800) return { action: "deny" };
    lastGlobalOpenTime = now;
    if (views.size < 12) mainWindow?.webContents.send('tabs:openNew', { url });
    return { action: "deny" };
  });

  // Right-click context menu
  wc.on('context-menu', (_e, params) => {
    const items = [];

    if (params.linkURL) {
      items.push(
        { label: 'Otvoriť odkaz v novej karte', click: () => mainWindow?.webContents.send('tabs:openNew', { url: params.linkURL }) },
        { label: 'Kopírovať URL odkazu', click: () => clipboard.writeText(params.linkURL) },
        { type: 'separator' }
      );
    }

    if (params.mediaType === 'image' && params.srcURL) {
      items.push(
        { label: 'Kopírovať obrázok', click: () => {
          wc.copyImageAt(params.x, params.y);
        }},
        { label: 'Kopírovať URL obrázka', click: () => clipboard.writeText(params.srcURL) },
        { type: 'separator' }
      );
    }

    if (params.selectionText) {
      items.push(
        { label: 'Kopírovať', role: 'copy' },
        { label: `Hľadať "${params.selectionText.slice(0, 30)}${params.selectionText.length > 30 ? '…' : ''}"`, click: () => {
          mainWindow?.webContents.send('tabs:openNew', { url: `https://www.google.com/search?q=${encodeURIComponent(params.selectionText)}` });
        }},
        { type: 'separator' }
      );
    }

    items.push(
      { label: 'Späť', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
      { label: 'Dopredu', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
      { label: 'Obnoviť', click: () => wc.reload() },
      { type: 'separator' },
      { label: 'Kopírovať URL stránky', click: () => clipboard.writeText(wc.getURL()) },
      { label: 'Zobraziť zdrojový kód', click: () => {
        const srcWin = new BrowserWindow({ width: 1100, height: 800, title: `Zdrojový kód — ${wc.getURL()}` });
        srcWin.loadURL(`view-source:${wc.getURL()}`);
      }},
      { label: 'Snímka celej stránky…', click: async () => {
        try {
          const dims = await wc.executeJavaScript('({ w: Math.max(document.body.scrollWidth, document.documentElement.scrollWidth), h: Math.max(document.body.scrollHeight, document.documentElement.scrollHeight) })');
          const v = activeTabId ? views.get(activeTabId) : null;
          if (!v) return;
          const orig = v.getBounds();
          v.setBounds({ x: 0, y: 0, width: Math.min(dims.w || 1440, 3840), height: Math.min(dims.h || 900, 20000) });
          await new Promise(r => setTimeout(r, 400));
          const img = await wc.capturePage();
          v.setBounds(orig);
          const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
            title: 'Uložiť snímku stránky',
            defaultPath: `screenshot-${Date.now()}.png`,
            filters: [{ name: 'PNG', extensions: ['png'] }],
          });
          if (!canceled && filePath) { require('fs').writeFileSync(filePath, img.toPNG()); shell.showItemInFolder(filePath); }
        } catch {}
      }},
      { label: 'Zobraziť v Nástroje vývojára', click: () => wc.openDevTools({ mode: 'detach' }) },
    );

    if (items.length > 0) {
      Menu.buildFromTemplate(items).popup({ window: mainWindow });
    }
  });

  return view;
}

function destroyTab(tabId) {
  const v = views.get(tabId);
  if (!v) return;
  try {
    if (mainWindow?.getBrowserView() === v) mainWindow.setBrowserView(null);
  } catch {}
  try {
    v.webContents.destroy();
  } catch {}
  views.delete(tabId);

  if (activeTabId === tabId) {
    activeTabId = null;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    title: "NovaOS Browser",
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 16 },
    vibrancy: "under-window",          // macOS Liquid Glass vibrancy
    visualEffectState: "active",
    backgroundColor: "#00000000",      // transparent for vibrancy
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // UA musí byť nastavené PRED loadURL — inak webContents zdedí pôvodný Electron UA
  const macUA = getUserAgent();
  _cachedUA = macUA;
  mainWindow.webContents.setUserAgent(macUA);
  session.defaultSession.setUserAgent(macUA);
  session.fromPartition('persist:nova').setUserAgent(macUA);
  app.userAgentFallback = macUA;

  if (isDev) {
    mainWindow.loadURL(DEV_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, "..", "dist", "index.html"));
  }

  mainWindow.on("closed", () => {
    globalShortcut.unregisterAll();
    mainWindow = null;
  });

  // ── BrowserView bounds: resize + maximize/restore ─────────────
  const relayoutView = () => {
    const v = activeTabId ? views.get(activeTabId) : null;
    if (v) setViewBounds(v);
    // Also send window state to renderer
    mainWindow?.webContents.send('window:state', {
      isMaximized: mainWindow.isMaximized(),
      isFullScreen: mainWindow.isFullScreen(),
      bounds: mainWindow.getBounds(),
    });
  };
  mainWindow.on("resize", relayoutView);
  mainWindow.on("maximize", relayoutView);
  mainWindow.on("unmaximize", relayoutView);
  mainWindow.on("enter-full-screen", relayoutView);
  mainWindow.on("leave-full-screen", relayoutView);
  mainWindow.on("move", relayoutView);

  // Clear renderer-side browsing history when clearHistoryOnExit is on.
  // Uses event.preventDefault() to hold the window open until executeJavaScript
  // completes (or times out after 2 s), then calls destroy() to actually close.
  // destroy() bypasses the 'close' event so this handler does not fire twice.
  // On non-macOS: windows close before before-quit → this is the only reliable place.
  // On macOS Cmd+Q: before-quit fires first (clears session data), then 'close' fires
  //   here and clears nova_history_v1. Both paths complete correctly.
  // Bookmarks (nova_bookmarks_v2), theme (nova_theme), vault and settings are
  // stored in different places and are intentionally NOT touched.
  mainWindow.on("close", async (event) => {
    if (!settingsStore.get('clearHistoryOnExit')) return;
    if (mainWindow?.webContents?.isDestroyed()) return;
    event.preventDefault(); // hold the window open while JS runs
    try {
      const jsPromise = mainWindow.webContents.executeJavaScript(
        "localStorage.removeItem('nova_history_v1')"
      );
      // 2-second safety timeout — if the renderer is unresponsive (e.g. crashed),
      // we still close the window. In that edge case nova_history_v1 is NOT cleared.
      // This is a known limitation: reliable clearing requires moving history storage
      // out of the renderer's localStorage (e.g. to a main-process file cleared by
      // the before-quit handler). The SettingsModal sub-text documents this.
      await Promise.race([jsPromise, new Promise(r => setTimeout(r, 2000))]);
    } catch {}
    mainWindow.destroy(); // close without re-triggering 'close'
  });

  // ── Global keyboard shortcuts ─────────────────────────────────
  app.whenReady().then(() => {
    globalShortcut.register('CommandOrControl+T', () => {
      mainWindow?.webContents.send('shortcut:newTab');
    });
    globalShortcut.register('CommandOrControl+W', () => {
      mainWindow?.webContents.send('shortcut:closeTab');
    });
    globalShortcut.register('CommandOrControl+R', () => {
      mainWindow?.webContents.send('shortcut:reload');
    });
    globalShortcut.register('CommandOrControl+Shift+R', () => {
      mainWindow?.webContents.send('shortcut:hardReload');
    });
    globalShortcut.register('CommandOrControl+L', () => {
      mainWindow?.webContents.send('shortcut:focusAddress');
    });
    globalShortcut.register('CommandOrControl+Left', () => {
      mainWindow?.webContents.send('shortcut:back');
    });
    globalShortcut.register('CommandOrControl+Right', () => {
      mainWindow?.webContents.send('shortcut:forward');
    });
    globalShortcut.register('CommandOrControl+Shift+H', () => {
      mainWindow?.webContents.send('shortcut:history');
    });
    globalShortcut.register('CommandOrControl+D', () => {
      mainWindow?.webContents.send('shortcut:bookmark');
    });
    globalShortcut.register('CommandOrControl+Alt+I', () => {
      mainWindow?.webContents.send('shortcut:devTools');
    });
    globalShortcut.register('CommandOrControl+U', () => {
      mainWindow?.webContents.send('shortcut:viewSource');
    });
    globalShortcut.register('CommandOrControl+Shift+S', () => {
      mainWindow?.webContents.send('shortcut:screenshot');
    });
  });

  // Initialize content blocker + password manager
  settingsStore.setup(mainWindow);
  contentBlocker.setup(mainWindow);
  passwordManager.setup(mainWindow);

  // Apply DNS-over-HTTPS from saved settings
  applyDnsSettings();

  // Re-apply DoH whenever the user changes DNS settings
  settingsStore.onSettingChange((key) => {
    if (key === 'dnsOverHttps' || key === 'dnsProvider' || key === 'customDnsUrl') {
      applyDnsSettings();
    }
  });

  // Register session preloads for BrowserViews
  const novaSession = session.fromPartition('persist:nova');

  const ytPreload = path.join(__dirname, 'yt-adblock-preload.cjs');
  const afPreload = path.join(__dirname, 'autofill-preload.cjs');

  try {
    novaSession.registerPreloadScript({ id: 'nova-yt-adblock', type: 'frame', filePath: ytPreload });
    novaSession.registerPreloadScript({ id: 'nova-autofill',   type: 'frame', filePath: afPreload });
  } catch {
    const existing = novaSession.getPreloads?.() || [];
    novaSession.setPreloads?.([...new Set([...existing, ytPreload, afPreload])]);
  }

  // ── Permission request handler: enforce global defaults from settings ─────────
  // 'allow' → grant, 'block' → deny, 'ask' → Electron app dialog with per-origin session memory
  const PERM_SETTINGS = {
    notifications:                'defaultNotifications',
    geolocation:                  'defaultLocation',
    camera:                       'defaultCamera',
    microphone:                   'defaultMicrophone',
    'display-capture':            'defaultScreenCapture', // screen sharing — separate from camera
    media:                        'defaultCamera',         // legacy name used by some Chromium internals
  };
  // Always block: fingerprinting risk or high-security sensitivity
  const PERM_ALWAYS_BLOCK = new Set(['midi', 'midiSysex', 'clipboard-read', 'payment']);
  // Always allow — intentional:
  //   fullscreen: industry standard (video players, games); user can exit with Esc/F11.
  //   pointerLock: required by web games; user can exit with Esc; Chromium requires a user gesture.
  //   clipboard-sanitized-write: permits controlled paste (site supplies text, never reads clipboard).
  const PERM_ALWAYS_ALLOW = new Set(['fullscreen', 'pointerLock', 'clipboard-sanitized-write']);
  // Session-scoped memory: `${origin}:${permission}` → true/false
  // Both setPermissionRequestHandler and setDisplayMediaRequestHandler below close over
  // this same Map (closures capture the binding, not a copy). Decisions written by one
  // handler are immediately visible to the other. The Map is window-instance-scoped:
  // if the window is closed and re-opened on macOS, remembered decisions are cleared —
  // intentionally, as a privacy-positive behavior.
  const permissionDecisions = new Map();

  // ── Permission check handler: synchronous pre-filter (runs BEFORE request handler) ─
  // Docs: "Most web APIs do a permission check and then make a permission request if the
  // check is denied." — so this is the first gate; the request handler (dialog) only fires
  // when the check passes. webContents may be null (service workers, notifications check).
  novaSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    // Always-block list: never pass check regardless of settings
    if (PERM_ALWAYS_BLOCK.has(permission)) return false;
    // Always-allow list: skip further logic
    if (PERM_ALWAYS_ALLOW.has(permission)) return true;

    // display-capture: enforce 'block' and remembered denials (gates getDisplayMedia AND
    // getUserMedia/chromeMediaSource path — both use this permission type)
    if (permission === 'display-capture') {
      const capSetting = settingsStore.get('defaultScreenCapture') || 'block';
      if (capSetting === 'block') return false;
      if (capSetting === 'ask') {
        const rem = permissionDecisions.get(`${requestingOrigin}:display-capture`);
        if (rem === false) return false;
      }
      return true; // 'allow' or 'ask' first-time — request handler / display media handler takes over
    }

    const settingKey = PERM_SETTINGS[permission];
    if (!settingKey) return false; // unknown permission — deny by default (safe reject)

    const setting = settingsStore.get(settingKey) || 'ask';
    if (setting === 'block') return false;
    if (setting === 'allow') return true;

    // 'ask': enforce remembered decisions so the request handler dialog is not shown again
    const rem = permissionDecisions.get(`${requestingOrigin}:${permission}`);
    if (rem === false) return false;
    if (rem === true) return true;

    // Not yet remembered → pass the check; request handler will show the dialog
    return true;
  });

  novaSession.setPermissionRequestHandler(async (webContents, permission, callback) => {
    if (PERM_ALWAYS_ALLOW.has(permission)) return callback(true);
    if (PERM_ALWAYS_BLOCK.has(permission)) return callback(false);

    // display-capture: setDisplayMediaRequestHandler handles dialog + OS picker.
    // We enforce 'block' and remembered denials here because this permission covers
    // BOTH navigator.mediaDevices.getDisplayMedia() AND the legacy getUserMedia()
    // with chromeMediaSource constraints — setDisplayMediaRequestHandler may not
    // intercept the getUserMedia path, so early denial here is the safe gate.
    if (permission === 'display-capture') {
      const captureSetting = settingsStore.get('defaultScreenCapture') || 'block';
      if (captureSetting === 'block') return callback(false);
      if (captureSetting === 'ask') {
        let capOrigin = '';
        try { capOrigin = new URL(webContents.getURL()).origin; } catch {}
        const remembered = permissionDecisions.get(`${capOrigin}:display-capture`);
        if (remembered === false) return callback(false); // remembered deny gates both API paths
      }
      return callback(true); // 'allow' or 'ask' first-time — display media handler takes over
    }

    const settingKey = PERM_SETTINGS[permission];
    const setting = settingKey ? (settingsStore.get(settingKey) || 'ask') : 'block';
    if (setting === 'allow') return callback(true);
    if (setting === 'block') return callback(false);

    // 'ask': check per-origin session memory first
    let origin = '';
    try { origin = new URL(webContents.getURL()).origin; } catch {}
    const memKey = `${origin}:${permission}`;
    if (permissionDecisions.has(memKey)) return callback(permissionDecisions.get(memKey));

    if (!mainWindow) return callback(false);
    const permNames = {
      notifications: 'Oznámenia', geolocation: 'Poloha',
      camera: 'Kamera', microphone: 'Mikrofón', media: 'Kamera / Mikrofón',
    };
    try {
      const { response, checkboxChecked } = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        buttons: ['Povoliť', 'Blokovať'],
        defaultId: 1,
        cancelId: 1,
        checkboxLabel: 'Zapamätať si pre túto stránku',
        checkboxChecked: false,
        title: 'Povolenie',
        message: `"${origin || 'Neznáma stránka'}" žiada o prístup: ${permNames[permission] || permission}`,
      });
      const granted = response === 0;
      if (checkboxChecked) permissionDecisions.set(memKey, granted);
      callback(granted);
    } catch { callback(false); }
  });

  // ── Screen sharing source selection (Electron 17+) ────────────────────────────
  // Registered WITHOUT useSystemPicker opts, so this handler is ALWAYS invoked.
  // (Registering with opts={useSystemPicker:true} would bypass the handler on macOS 15+.)
  // Denial uses callback(null) — the only documented form; callback({}) is not specified.
  // Allow uses callback({}, {useSystemPicker:true}) — empty streams Object + OS picker.
  // The streams arg is ignored when useSystemPicker:true is set; null is not used for
  // allow because null always denies per the Electron docs.
  let _displayMediaDialogOpen = false; // guard against concurrent requests

  novaSession.setDisplayMediaRequestHandler(async (request, callback) => {
    const setting = settingsStore.get('defaultScreenCapture') || 'block';
    if (setting === 'block') return callback(null); // double-check; permission handler denies first

    // Top-level frame origin — iframe cannot spoof the site's displayed identity
    const topUrl = request.frame?.top?.url || request.frame?.url || '';
    let origin = '';
    try { origin = new URL(topUrl).origin; } catch {}
    const memKey = `${origin}:display-capture`;

    if (setting === 'ask') {
      const remembered = permissionDecisions.get(memKey);
      // remembered=false is already blocked by permission handler; check here for defense-in-depth
      if (remembered === false) return callback(null);
      // remembered=true: skip dialog, go directly to OS picker (zero extra confirmation dialogs)

      if (remembered !== true) {
        // Show dialog exactly once; concurrent requests denied while dialog is open
        if (_displayMediaDialogOpen) return callback(null);
        _displayMediaDialogOpen = true;
        try {
          if (!mainWindow) return callback(null);
          const { response, checkboxChecked } = await dialog.showMessageBox(mainWindow, {
            type: 'question',
            buttons: ['Vybrať zdroj', 'Blokovať'],
            defaultId: 1,
            cancelId: 1,
            checkboxLabel: 'Zapamätať si pre túto stránku',
            checkboxChecked: false,
            title: 'Zdieľanie obrazovky',
            message: `"${origin || 'Neznáma stránka'}" žiada o zdieľanie obrazovky`,
            detail: 'Po potvrdení vyberiete presné okno alebo celú obrazovku.',
          });
          const granted = response === 0;
          if (checkboxChecked) permissionDecisions.set(memKey, granted);
          if (!granted) return callback(null); // user denied — no OS picker
        } catch {
          return callback(null);
        } finally {
          _displayMediaDialogOpen = false;
        }
      }
    }

    // Allow: OS system picker lets user select the exact source
    callback({}, { useSystemPicker: true });
  });

  // ── Autofill: BrowserView → main → React UI (secure relay) ──────────────────
  // autofill:request comes from BrowserView preload — validate origin strictly
  ipcMain.on('autofill:request', (event, { domain }) => {
    if (event.sender === mainWindow?.webContents) return;
    if (event.senderFrame && event.senderFrame !== event.senderFrame.top) return;
    const senderUrl = event.senderFrame?.url || '';
    const senderDomain = hostnameOf(senderUrl);
    if (!senderDomain) return;
    try { const u = new URL(senderUrl); if (u.protocol !== 'http:' && u.protocol !== 'https:') return; } catch { return; }
    // Exact hostname match only — no subdomain widening
    if (typeof domain !== 'string' || senderDomain !== domain) return;
    if (!passwordManager.isUnlocked()) return;
    const entries = passwordManager.getEntriesForDomain(domain); // [{id, username, domain}], no passwords
    if (!entries.length) return;
    const tabId = [...views.entries()].find(([, v]) => v.webContents === event.sender)?.[0];
    if (!tabId) return;
    // Store authoritative context: entry IDs are from vault, not from renderer
    pendingAutofillFills.set(tabId, {
      domain,
      confirmedAt: Date.now(),
      entryIds: new Set(entries.map(e => e.id)),
    });
    mainWindow?.webContents.send('vault:autofillAvailable', {
      domain, tabId, entries, singleMatch: entries.length === 1,
    });
  });

  // autofill:savePrompt — from BrowserView; password stored in main process only
  ipcMain.on('autofill:savePrompt', (event, data) => {
    if (event.sender === mainWindow?.webContents) return;
    if (event.senderFrame && event.senderFrame !== event.senderFrame.top) return;
    const senderUrl = event.senderFrame?.url || '';
    const senderDomain = hostnameOf(senderUrl);
    if (!senderDomain) return;
    try { if (new URL(senderUrl).protocol !== 'https:') return; } catch { return; }
    if (typeof data.domain !== 'string' || senderDomain !== data.domain) return;
    if (typeof data.password !== 'string' || !data.password) return;

    const { randomUUID } = require('crypto');
    const token = randomUUID();
    pendingSavePrompts.set(token, {
      domain:    data.domain,
      url:       typeof data.url      === 'string' ? data.url.slice(0, 2000)      : '',
      username:  typeof data.username === 'string' ? data.username.slice(0, 320)  : '',
      password:  typeof data.password === 'string' ? data.password.slice(0, 1024) : '',
      title:     typeof data.title    === 'string' ? data.title.slice(0, 200)     : '',
      expiresAt: Date.now() + 120_000,
    });
    // React receives token + domain + username — NO password in IPC message
    mainWindow?.webContents.send('vault:savePrompt', {
      token,
      domain:   data.domain,
      url:      typeof data.url      === 'string' ? data.url.slice(0, 2000)  : '',
      username: typeof data.username === 'string' ? data.username.slice(0, 320) : '',
      title:    typeof data.title    === 'string' ? data.title.slice(0, 200) : '',
    });
  });

  // vault:confirmSavePrompt — React sends token after user clicks "Uložiť"
  // Main retrieves stored password and saves directly — renderer never sees the password
  ipcMain.handle('vault:confirmSavePrompt', (event, { token, username }) => {
    if (!isTrustedSender(event)) return { ok: false };
    const pending = pendingSavePrompts.get(token);
    if (!pending) return { ok: false, error: 'Token neplatný alebo expiroval' };
    if (Date.now() > pending.expiresAt) {
      pendingSavePrompts.delete(token);
      return { ok: false, error: 'Token vypršal' };
    }
    pendingSavePrompts.delete(token); // one-time use
    const finalUsername = typeof username === 'string' && username.trim() ? username.trim() : pending.username;
    return passwordManager.saveEntryDirect({
      id:       require('crypto').randomUUID(),
      domain:   pending.domain,
      url:      pending.url,
      username: finalUsername,
      password: pending.password, // from main-process store only
      notes:    '',
    });
  });

  // autofill:fill — React sends {tabId, entryId}; main fetches credentials from vault
  ipcMain.handle('autofill:fill', (event, { tabId, entryId }) => {
    if (!isTrustedSender(event)) return { ok: false };

    const pending = pendingAutofillFills.get(tabId);
    if (!pending) return { ok: false, error: 'Žiadne čakajúce potvrdenie autofill' };
    if (Date.now() - pending.confirmedAt > 90_000) {
      pendingAutofillFills.delete(tabId);
      return { ok: false, error: 'Potvrdenie autofill vypršalo' };
    }

    // Verify entryId is one the vault returned — renderer cannot spoof a different entry
    if (typeof entryId !== 'string' || !pending.entryIds.has(entryId)) {
      pendingAutofillFills.delete(tabId);
      return { ok: false, error: 'EntryId nezodpovedá potvrdenému výberu' };
    }

    const view = views.get(tabId);
    if (!view) { pendingAutofillFills.delete(tabId); return { ok: false }; }

    // Exact hostname match — no subdomain drift
    const currentDomain = hostnameOf(view.webContents.getURL());
    if (!currentDomain || currentDomain !== pending.domain) {
      pendingAutofillFills.delete(tabId);
      return { ok: false, error: 'Doména BrowserView sa zmenila' };
    }

    const creds = passwordManager.getPasswordById(entryId); // retrieved from vault, not renderer
    if (!creds) { pendingAutofillFills.delete(tabId); return { ok: false }; }

    pendingAutofillFills.delete(tabId); // one-time use
    view.webContents.send('autofill:fill', { username: creds.username, password: creds.password });
    return { ok: true };
  });
}

app.whenReady().then(() => {
  createWindow();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

// Clear session data on quit when user has enabled clearHistoryOnExit
let _clearingOnQuit = false;
app.on('before-quit', async (event) => {
  if (_clearingOnQuit) return; // avoid re-entry
  if (!settingsStore.get('clearHistoryOnExit')) return;
  event.preventDefault();
  _clearingOnQuit = true;
  try {
    const s = session.fromPartition('persist:nova');
    // Clear website session data (BrowserView cookies, site localStorage, IndexedDB, cache).
    // Does NOT touch the React renderer's localStorage (bookmarks, theme — different partition).
    // Vault and settings are stored as files in userData, completely outside session storage.
    // The renderer's nova_history_v1 is cleared in mainWindow's 'close' handler instead,
    // because on non-macOS mainWindow is already destroyed by the time before-quit fires.
    await s.clearStorageData({
      storages: ['cookies', 'localstorage', 'sessionstorage', 'indexdb', 'websql', 'serviceworkers', 'cachestorage'],
    });
    await s.clearCache();
  } catch {}
  app.quit();
});

/** IPC API pre React UI */
ipcMain.handle("tabs:create", async (event, { tabId, url }) => {
  if (!isTrustedSender(event)) return { ok: false };
  // Validate URL before creating BrowserView (no view for bad URLs)
  if (url && !isAllowedWebUrl(url)) return { ok: false, error: 'Nepodporovaný protokol' };
  const view = createOrGetView(tabId);
  if (url) {
    homeTabs.delete(tabId);
    view.webContents.loadURL(url);
  } else {
    homeTabs.add(tabId);
  }
  return { ok: true };
});

ipcMain.handle("tabs:activate", async (event, { tabId }) => {
  if (!isTrustedSender(event)) return { ok: false };
  activeTabId = tabId;
  const view = createOrGetView(tabId);
  const currentUrl = view.webContents.getURL();
  if (homeTabs.has(tabId)) {
    if (mainWindow) mainWindow.setBrowserView(null);
  } else {
    attachActiveView();
  }
  return {
    ok: true,
    url: currentUrl || 'nova://home',
    canGoBack: view.webContents.navigationHistory.canGoBack(),
    canGoForward: view.webContents.navigationHistory.canGoForward(),
  };
});

ipcMain.handle("tabs:close", async (event, { tabId }) => {
  if (!isTrustedSender(event)) return { ok: false };
  destroyTab(tabId);
  return { ok: true };
});

ipcMain.handle("tabs:navigate", async (event, { tabId, url }) => {
  if (!isTrustedSender(event)) return { ok: false };
  if (url === "nova://home") {
    homeTabs.add(tabId);
    if (mainWindow && activeTabId === tabId) mainWindow.setBrowserView(null);
    return { ok: true };
  }
  // Parse URL with URL constructor for reliable scheme detection
  let finalUrl;
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { ok: false, error: 'Nepodporovaný protokol' };
    }
    finalUrl = url;
  } catch {
    // Not a valid URL — treat as bare hostname and add https://
    if (/\s/.test(url) || url.length === 0) return { ok: false, error: 'Neplatná adresa' };
    finalUrl = 'https://' + url;
  }
  homeTabs.delete(tabId);
  const view = createOrGetView(tabId);
  try {
    await view.webContents.loadURL(finalUrl);
  } catch {
    // No HTTP fallback — let the browser show the error page
  }
  if (activeTabId === tabId) attachActiveView();
  return { ok: true };
});

ipcMain.handle("tabs:back", async (event, { tabId }) => {
  if (!isTrustedSender(event)) return { ok: false };
  const view = createOrGetView(tabId);
  if (view.webContents.navigationHistory.canGoBack()) view.webContents.goBack();
  return { ok: true };
});

ipcMain.handle("tabs:forward", async (event, { tabId }) => {
  if (!isTrustedSender(event)) return { ok: false };
  const view = createOrGetView(tabId);
  if (view.webContents.navigationHistory.canGoForward()) view.webContents.goForward();
  return { ok: true };
});

ipcMain.handle("tabs:reload", async (event, { tabId }) => {
  if (!isTrustedSender(event)) return { ok: false };
  const view = createOrGetView(tabId);
  view.webContents.reload();
  return { ok: true };
});

ipcMain.handle("tabs:hardReload", async (event, { tabId }) => {
  if (!isTrustedSender(event)) return { ok: false };
  const view = createOrGetView(tabId);
  view.webContents.reloadIgnoringCache();
  return { ok: true };
});

ipcMain.handle("session:clearCookies", async (event) => {
  if (!isTrustedSender(event)) return { ok: false };
  const s = session.fromPartition('persist:nova');
  await s.clearStorageData({ storages: ['cookies', 'localstorage', 'sessionstorage', 'indexdb', 'websql', 'serviceworkers', 'cachestorage'] });
  return { ok: true };
});

ipcMain.handle("session:clearCache", async (event) => {
  if (!isTrustedSender(event)) return { ok: false };
  const s = session.fromPartition('persist:nova');
  await s.clearCache();
  return { ok: true };
});

ipcMain.handle("session:getCookies", async (event, { url }) => {
  if (!isTrustedSender(event)) return [];
  const s = session.fromPartition('persist:nova');
  const cookies = await s.cookies.get(url ? { url } : {});
  return cookies.map(c => ({ name: c.name, domain: c.domain, path: c.path, secure: c.secure, httpOnly: c.httpOnly, session: c.session, expirationDate: c.expirationDate }));
});

// Debug: find ad elements on current page
ipcMain.handle("debug:findAds", async (event) => {
  if (!isTrustedSender(event)) return { error: 'Unauthorized' };
  const v = activeTabId ? views.get(activeTabId) : null;
  if (!v) return { error: 'no view' };
  const result = await v.webContents.executeJavaScript(`
    (function() {
      const AD_LABEL = /reklama|advertisement/i;
      const found = [];
      document.querySelectorAll('*').forEach(el => {
        const rect = el.getBoundingClientRect();
        if (rect.width < 50 || rect.height < 20) return;
        const ownText = [...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).join('').trim();
        const allText = el.textContent.trim();
        if (AD_LABEL.test(ownText) || (AD_LABEL.test(allText) && el.children.length <= 3)) {
          found.push({
            tag: el.tagName,
            id: el.id,
            cls: el.className.toString().substring(0,80),
            text: allText.substring(0,50),
            w: Math.round(rect.width),
            h: Math.round(rect.height),
            parent_id: el.parentElement?.id,
            parent_cls: el.parentElement?.className?.toString()?.substring(0,60)
          });
        }
      });
      return found.slice(0,10);
    })()
  `);
  return result;
});

ipcMain.handle("layout:setBounds", async (event, bounds) => {
  if (!isTrustedSender(event)) return { ok: false };
  lastBounds = bounds;
  const v = activeTabId ? views.get(activeTabId) : null;
  if (v && !viewHidden) setViewBounds(v);
  return { ok: true };
});

// Hide/show BrowserView when modals open — BrowserView is a native layer above React UI
let viewHidden = false;
ipcMain.handle("layout:hideView", async (event) => {
  if (!isTrustedSender(event)) return { ok: false };
  viewHidden = true;
  const v = activeTabId ? views.get(activeTabId) : null;
  if (v && mainWindow) v.setBounds({ x: 0, y: 0, width: 0, height: 0 });
  return { ok: true };
});
ipcMain.handle("layout:showView", async (event) => {
  if (!isTrustedSender(event)) return { ok: false };
  viewHidden = false;
  const v = activeTabId ? views.get(activeTabId) : null;
  if (v) setViewBounds(v);
  return { ok: true };
});

// ── Page utilities ────────────────────────────────────────────────────────────

ipcMain.handle("page:openDevTools", async (event, { tabId }) => {
  if (!isTrustedSender(event)) return { ok: false };
  const v = views.get(tabId);
  if (!v) return { ok: false };
  v.webContents.openDevTools({ mode: 'detach' });
  return { ok: true };
});

ipcMain.handle("page:viewSource", async (event, { tabId }) => {
  if (!isTrustedSender(event)) return { ok: false };
  const v = views.get(tabId);
  if (!v) return { ok: false };
  const url = v.webContents.getURL();
  if (!url || url === 'about:blank') return { ok: false };
  const srcWin = new BrowserWindow({ width: 1100, height: 800, title: `Zdrojový kód — ${url}` });
  srcWin.loadURL(`view-source:${url}`);
  return { ok: true };
});

ipcMain.handle("page:screenshot", async (event, { tabId }) => {
  if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
  const v = views.get(tabId);
  if (!v) return { ok: false, error: 'Žiadna aktívna karta' };
  try {
    const wc = v.webContents;
    // Get full page scroll dimensions
    const dims = await wc.executeJavaScript(
      '({ w: Math.max(document.body.scrollWidth, document.documentElement.scrollWidth), h: Math.max(document.body.scrollHeight, document.documentElement.scrollHeight) })'
    );
    const fullW = Math.min(dims.w || 1440, 3840);
    const fullH = Math.min(dims.h || 900, 20000);

    // Expand BrowserView to full page, capture, restore
    const orig = v.getBounds();
    v.setBounds({ x: 0, y: 0, width: fullW, height: fullH });
    await new Promise(r => setTimeout(r, 400));
    const img = await wc.capturePage();
    v.setBounds(orig);

    const { filePath, canceled } = await dialog.showSaveDialog(mainWindow, {
      title: 'Uložiť snímku stránky',
      defaultPath: `screenshot-${Date.now()}.png`,
      filters: [{ name: 'PNG obrázok', extensions: ['png'] }],
    });
    if (canceled || !filePath) return { ok: false, cancelled: true };
    require('fs').writeFileSync(filePath, img.toPNG());
    shell.showItemInFolder(filePath);
    return { ok: true, path: filePath };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("app:openExternal", async (event, url) => {
  if (!isTrustedSender(event)) return { ok: false };
  // Only open http/https URLs externally to prevent protocol abuse
  if (!isAllowedWebUrl(url)) return { ok: false, error: 'Nepodporovaný protokol' };
  await shell.openExternal(url);
  return { ok: true };
});

// app:getVersion — guarded (BrowserViews have no legitimate need for the app version)
ipcMain.handle("app:getVersion", async (event) => {
  if (!isTrustedSender(event)) return '';
  return app.getVersion();
});

ipcMain.handle("app:showSaveDialog", async (event, { filename }) => {
  if (!isTrustedSender(event)) return { canceled: true };
  if (!mainWindow) return { canceled: true };
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: filename,
    buttonLabel: 'Stiahnuť',
  });
  return result;
});

ipcMain.handle("window:getState", async (event) => {
  if (!isTrustedSender(event)) return { isMaximized: false, isFullScreen: false };
  return {
    isMaximized: mainWindow?.isMaximized() ?? false,
    isFullScreen: mainWindow?.isFullScreen() ?? false,
  };
});

ipcMain.handle("app:checkUpdate", async (event) => {
  if (!isTrustedSender(event)) return { current: '', latest: '', hasUpdate: false };
  const https = require('https');
  const currentVersion = app.getVersion();
  return new Promise(resolve => {
    const req = https.get(
      { hostname: 'api.github.com', path: '/repos/novaos/browser/releases/latest',
        headers: { 'User-Agent': 'NovaOS-Browser/' + currentVersion } },
      res => {
        let data = '';
        res.on('data', d => { data += d; });
        res.on('end', () => {
          try {
            const json = JSON.parse(data);
            resolve({ current: currentVersion, latest: json.tag_name?.replace(/^v/, '') || currentVersion, hasUpdate: false });
          } catch { resolve({ current: currentVersion, latest: currentVersion, hasUpdate: false }); }
        });
      }
    );
    req.on('error', () => resolve({ current: currentVersion, latest: currentVersion, hasUpdate: false }));
    req.setTimeout(5000, () => { req.destroy(); resolve({ current: currentVersion, latest: currentVersion, hasUpdate: false }); });
  });
});
