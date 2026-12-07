// NovaOS Content Blocker — powered by @cliqz/adblocker-electron
// Same filter engine as Brave Browser / uBlock Origin
'use strict';
const { session, ipcMain, app } = require('electron');
const path = require('path');
const fs = require('fs');
const settingsStore = require('./settingsStore.cjs');

// ── State ───────────────────────────────────────────────────────────────────
const stats = { blocked: 0, allowed: 0, byDomain: {} };
// per-tab stats: wcId -> { blocked: number, byDomain: { domain: { count, types: Set } } }
const tabStats = new Map();
const wcIdToTabId = new Map(); // webContentsId -> tabId
const disabledHosts = new Set();
let enabled = true;
let mainWindow = null;
let blocker = null;       // ElectronBlocker instance (null until loadBlocker resolves)
let _AdRequest = null;    // cached Request class from adblocker-electron
let _novaSession = null;  // cached session reference for proxy changes

// Per-webContents HTTPS-only redirect tracking.
// Map<wcId, Map<httpsUrl, {httpUrl, at}>> — entries expire after 30 s and are consumed on use.
// Keyed by wcId so concurrent tabs cannot trigger each other's fallback dialogs.
const httpsOnlyRedirected = new Map();

function isTrustedSender(event) {
  return mainWindow && event.sender === mainWindow.webContents;
}

function getDomain(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// Return the registrable domain (eTLD+1) for cross-origin cookie checks.
// Handles common pseudo-TLDs (.co.uk, .com.au, .gov.uk) with a simple heuristic;
// not a full public-suffix-list implementation, but correct for the vast majority of sites.
function registrableDomain(hostname) {
  if (!hostname) return '';
  // IPv4 and IPv6 addresses — treat the literal address as its own domain
  if (/^[\d.]+$/.test(hostname) || hostname.startsWith('[')) return hostname;
  const parts = hostname.replace(/^www\./, '').split('.');
  if (parts.length <= 2) return parts.join('.');
  const sld = parts[parts.length - 2];
  if (/^(co|com|org|net|gov|edu|ac|ne|or|gen)$/i.test(sld)) return parts.slice(-3).join('.');
  return parts.slice(-2).join('.');
}

// wcId → registrable domain of the current top-level page.
// Updated on did-navigate and did-finish-load in attachToView; used by cookie check in
// onBeforeSendHeaders/onHeadersReceived to identify third-party requests.
const wcPageDomain = new Map();

function recordTabBlock(wcId, domain, type) {
  if (!wcId || !domain) return;
  if (!tabStats.has(wcId)) tabStats.set(wcId, { blocked: 0, byDomain: {} });
  const ts = tabStats.get(wcId);
  ts.blocked++;
  if (!ts.byDomain[domain]) ts.byDomain[domain] = { count: 0, types: [] };
  ts.byDomain[domain].count++;
  if (!ts.byDomain[domain].types.includes(type)) ts.byDomain[domain].types.push(type);
  // broadcast per-tab stats
  mainWindow?.webContents.send('privacy:tabStats', {
    wcId,
    blocked: ts.blocked,
    byDomain: Object.entries(ts.byDomain)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 20)
      .map(([d, v]) => ({ domain: d, count: v.count, types: v.types })),
  });
}

function broadcastStats() {
  try {
    mainWindow?.webContents.send('privacy:stats', {
      blocked: stats.blocked,
      enabled,
      topBlocked: Object.entries(stats.byDomain)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([domain, count]) => ({ domain, count })),
    });
  } catch {}
}

// ── Load filter lists ────────────────────────────────────────────────────────
// EasyList + EasyPrivacy + uBlock Origin lists (same as Brave/Firefox ETP)
const FILTER_LISTS = [
  'https://easylist.to/easylist/easylist.txt',
  'https://easylist.to/easylist/easyprivacy.txt',
  'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters.txt',
  'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/privacy.txt',
  'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/unbreak.txt',
  'https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/badware.txt',
  // AdGuard Tracking Protection — Hotjar, Amplitude, Lucky Orange, FullStory, Mixpanel, etc.
  'https://filters.adtidy.org/extension/ublock/filters/3.txt',
  // Fanboy Social — Facebook Connect, Twitter widgets, TikTok embeds
  'https://easylist.to/easylist/fanboy-social.txt',
  // AdGuard Annoyances — Taboola, Outbrain, cookie banners, popups
  'https://filters.adtidy.org/extension/ublock/filters/14.txt',
  // Slovak/Czech specific
  'https://raw.githubusercontent.com/tomasko126/easylistczechandslovak/master/filters.txt',
];

function getEnabledUrls() {
  try {
    const lists = settingsStore.get('filterLists');
    if (Array.isArray(lists) && lists.length > 0) {
      return lists.filter(l => l.enabled !== false).map(l => l.url);
    }
  } catch {}
  return FILTER_LISTS.map(u => u); // fallback to hardcoded
}

async function buildBlocker(urls, onProgress) {
  const { ElectronBlocker } = require('@cliqz/adblocker-electron');
  const { net } = require('electron');
  const nodeFetch = net.fetch.bind(net);
  const cacheDir = path.join(app.getPath('userData'), 'nova-blocker');
  const cachePath = path.join(cacheDir, 'engine.bin');
  fs.mkdirSync(cacheDir, { recursive: true });

  let done = 0;
  const fetchWithProgress = async (url, opts) => {
    const r = await nodeFetch(url, opts);
    done++;
    onProgress?.(done, urls.length, url);
    return r;
  };

  const cacheStore = {
    path: cachePath,
    read: (p) => fs.promises.readFile(p),
    write: (p, data) => fs.promises.writeFile(p, data),
  };
  return ElectronBlocker.fromLists(fetchWithProgress, urls, {}, cacheStore);
}

async function loadBlocker() {
  const { ElectronBlocker } = require('@cliqz/adblocker-electron');
  const cacheDir = path.join(app.getPath('userData'), 'nova-blocker');
  const cachePath = path.join(cacheDir, 'engine.bin');
  fs.mkdirSync(cacheDir, { recursive: true });

  // Load from cache for fast startup
  if (fs.existsSync(cachePath)) {
    try {
      const data = fs.readFileSync(cachePath);
      blocker = ElectronBlocker.deserialize(data);
      console.log('✅ NovaOS Blocker: loaded from cache');
      return blocker;
    } catch {}
  }

  // No cache — download all enabled filter lists
  const urls = getEnabledUrls();
  try {
    blocker = await buildBlocker(urls);
    console.log(`✅ NovaOS Blocker: loaded ${urls.length} filter lists`);
  } catch (err) {
    console.error('❌ NovaOS Blocker: failed:', err.message);
    blocker = null;
  }
  return blocker;
}

// ── Proxy ────────────────────────────────────────────────────────────────────
async function applyProxySettings() {
  if (!_novaSession) return;
  const proxyEnabled = settingsStore.get('proxyEnabled');
  const proxyUrl     = settingsStore.get('proxyUrl');
  try {
    if (proxyEnabled && typeof proxyUrl === 'string' && proxyUrl.trim()) {
      await _novaSession.setProxy({ proxyRules: proxyUrl.trim() });
      console.log('✅ NovaOS Proxy: enabled →', proxyUrl.trim());
    } else {
      await _novaSession.setProxy({ mode: 'direct' });
    }
  } catch (e) {
    console.warn('⚠️ NovaOS Proxy: setProxy failed:', e.message);
  }
}

const TRACKER_DOMAINS = /doubleclick|googlesyndication|googleadservices|amazon-adsystem|taboola|outbrain|criteo|adnxs|rubiconproject|pubmatic|openx|moatads|casalemedia|hotjar|mixpanel|amplitude|heap\.io|fullstory|logrocket|mouseflow|crazyegg|clarity\.ms|pingdom|fingerprintjs/i;

// ── Setup ───────────────────────────────────────────────────────────────────
async function setup(win) {
  mainWindow = win;
  _novaSession = session.fromPartition('persist:nova');

  // Initialize enabled state from persisted settings
  enabled = settingsStore.get('blockAds') !== false || settingsStore.get('blockTrackers') !== false;

  // ── 1. Unified onBeforeRequest — registered immediately so HTTPS-only and
  //       YouTube blocking work before the full filter engine loads ────────────
  _novaSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, cb) => {
      const url = details.url;

      // HTTPS-only: redirect http → https (skip localhost).
      // Record per-webContents so did-fail-load can offer an HTTP fallback for the right tab.
      if (settingsStore.get('httpsOnly') && url.startsWith('http://')) {
        try {
          const u = new URL(url);
          if (u.hostname !== 'localhost' && u.hostname !== '127.0.0.1' && !u.hostname.endsWith('.localhost')) {
            const httpsUrl = url.replace(/^http:/, 'https:');
            const wcId = details.webContentsId;
            if (wcId !== undefined) {
              if (!httpsOnlyRedirected.has(wcId)) httpsOnlyRedirected.set(wcId, new Map());
              httpsOnlyRedirected.get(wcId).set(httpsUrl, { httpUrl: url, at: Date.now() });
            }
            return cb({ redirectURL: httpsUrl });
          }
        } catch {}
      }

      if (!enabled) return cb({});

      const host = getDomain(url);
      if (host && disabledHosts.has(host)) return cb({});

      // YouTube-specific ad network patterns (before full blocker — works immediately)
      if (YOUTUBE_AD_PATTERNS.some(p => p.test(url))) {
        stats.blocked++;
        if (host) stats.byDomain[host] = (stats.byDomain[host] || 0) + 1;
        recordTabBlock(details.webContentsId, host, details.resourceType || 'other');
        broadcastStats();
        return cb({ cancel: true });
      }

      // Filter engine blocking (available after loadBlocker() resolves)
      if (blocker && _AdRequest) {
        try {
          const request = _AdRequest.fromRawDetails({
            url,
            sourceUrl: details.referrer || '',
            type: details.resourceType || 'other',
          });
          const { match } = blocker.match(request);
          if (match) {
            stats.blocked++;
            if (host) stats.byDomain[host] = (stats.byDomain[host] || 0) + 1;
            recordTabBlock(details.webContentsId, host, details.resourceType || 'other');
            broadcastStats();
            return cb({ cancel: true });
          }
        } catch {}
      }

      stats.allowed++;
      cb({});
    }
  );

  // Load filter engine asynchronously — handler picks it up via closure once ready
  loadBlocker().then(b => {
    if (b) {
      _AdRequest = require('@cliqz/adblocker-electron').Request;
      console.log('✅ NovaOS Blocker: network blocking active');
    }
  });

  // ── 2. Request headers: privacy hardening + opt-in features ─────────────────
  _novaSession.webRequest.onBeforeSendHeaders(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, cb) => {
      const h = { ...details.requestHeaders };

      // Always strip IP-forwarding headers (no opt-out — harmless to servers)
      delete h['X-Forwarded-For'];
      delete h['CF-Connecting-IP'];
      delete h['X-Real-Ip'];

      // Fingerprint protection: strip UA Client Hints
      if (settingsStore.get('blockFingerprint')) {
        // Strip for all domains when protection is ON
        delete h['Sec-CH-UA'];
        delete h['Sec-CH-UA-Mobile'];
        delete h['Sec-CH-UA-Platform'];
        delete h['Sec-CH-UA-Full-Version'];
        delete h['Sec-CH-UA-Full-Version-List'];
        delete h['Sec-CH-UA-Arch'];
        delete h['Sec-CH-UA-Model'];
        delete h['Sec-CH-UA-WoW64'];
        delete h['X-Client-Data'];
      } else if (TRACKER_DOMAINS.test(details.url)) {
        // Always strip for known ad/tracker domains even without blockFingerprint
        delete h['X-Client-Data'];
        delete h['Sec-CH-UA'];
        delete h['Sec-CH-UA-Mobile'];
        delete h['Sec-CH-UA-Platform'];
        delete h['Sec-CH-UA-Full-Version'];
      }

      // Do Not Track header (opt-in; note: ignored by most ad networks)
      if (settingsStore.get('doNotTrack')) {
        h['DNT'] = '1';
        h['Sec-GPC'] = '1'; // Global Privacy Control (Firefox's approach)
      }

      // Cookie behavior: 'strict' blocks third-party cookies by stripping Cookie headers
      // from cross-origin requests. Cross-origin = request eTLD+1 ≠ current page eTLD+1.
      // Electron 39 has no session-level cookie policy API; this is the supported approach.
      // Note: does NOT purge cookies already set before switching to 'strict'.
      if (settingsStore.get('cookieBehavior') === 'strict') {
        const reqDomain = registrableDomain(getDomain(details.url));
        const pageDomain = wcPageDomain.get(details.webContentsId) || '';
        if (pageDomain && reqDomain && reqDomain !== pageDomain) {
          delete h['Cookie'];
        }
      }

      cb({ requestHeaders: h });
    }
  );

  // ── 3. Security response headers ─────────────────────────────────────────────
  _novaSession.webRequest.onHeadersReceived(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, cb) => {
      const h = { ...details.responseHeaders };
      h['x-content-type-options'] = ['nosniff'];
      if (!h['x-frame-options']) h['x-frame-options'] = ['SAMEORIGIN'];
      delete h['report-to'];
      delete h['nel'];

      // Cookie behavior: 'strict' blocks third-party Set-Cookie by stripping the header
      // from cross-origin responses, preventing sites from setting cookies via cross-origin
      // subresources. Same cross-origin check as in onBeforeSendHeaders above.
      if (settingsStore.get('cookieBehavior') === 'strict') {
        const reqDomain = registrableDomain(getDomain(details.url));
        const pageDomain = wcPageDomain.get(details.webContentsId) || '';
        if (pageDomain && reqDomain && reqDomain !== pageDomain) {
          delete h['set-cookie'];  // Electron normalises response headers to lowercase
        }
      }

      cb({ responseHeaders: h });
    }
  );

  // ── 4. Proxy ──────────────────────────────────────────────────────────────────
  await applyProxySettings();

  // ── 5. Settings change listener ───────────────────────────────────────────────
  settingsStore.onSettingChange((key) => {
    if (key === 'blockAds' || key === 'blockTrackers') {
      enabled = settingsStore.get('blockAds') !== false || settingsStore.get('blockTrackers') !== false;
      broadcastStats();
    }
    if (key === 'proxyEnabled' || key === 'proxyUrl') {
      applyProxySettings().catch(() => {});
    }
  });

  console.log('✅ NovaOS Content Blocker initialized');
}

// Only pure search engine results pages skip cosmetic injection (to avoid breaking layout)
// YouTube, news sites etc. NEED cosmetic + scriptlet injection for ad blocking
const COSMETIC_SKIP_HOSTS = /^(www\.)?(google\.(com|sk|cz|de|co\.|at|pl|fr|es|it|nl)|bing\.com|duckduckgo\.com|ecosia\.org|startpage\.com)/i;

// YouTube-specific network patterns to block (served from Google infra, needs extra rules)
const YOUTUBE_AD_PATTERNS = [
  /youtube\.com\/api\/stats\/ads/,
  /youtube\.com\/pagead\//,
  /youtube\.com\/ptracking/,
  /youtube\.com\/youtubei\/v1\/log_event/,
  /youtube\.com\/get_video_info.*adformat/,
  /googleads\.g\.doubleclick\.net/,
  /static\.doubleclick\.net/,
];

// Generic ad-collapse script — hides empty ad containers after network blocking
const AD_COLLAPSE_SCRIPT = `(function(){
  'use strict';
  const AD_LABEL = /^(reklama|advertisement|reklame|werbung|anzeige|publicité|réclame|ogłoszenie|реклама|广告|inzerát|inzercia)$/i;

  // CSS to collapse empty iframes and known ad slot patterns
  const css = \`
    iframe[src=""],iframe[src="about:blank"],iframe:not([src]){display:none!important;visibility:hidden!important}
    [id*="google_ads"],[class*="google-ad"],[class*="googlead"],[id*="dfp-"],[class*="dfp-"],
    [id*="adunit"],[class*="ad-unit"],[class*="adUnit"],
    ins.adsbygoogle[data-ad-status="unfilled"],ins.adsbygoogle:empty,
    .ad-container:empty,.ad-slot:empty,.ad-wrapper:empty,
    [class*="banner-ad"]:empty,[id*="banner-ad"]:empty,
    #sticky-container,#tracking-container,
    [id*="sticky-ad"],[class*="sticky-ad"],[id*="adhesion"],[class*="adhesion"],
    [id*="interstitial"],[class*="interstitial"],
    [data-ad-unit],[data-ad-slot],[data-ad-id],
    [id*="gpt-ad"],[class*="gpt-ad"],[id*="div-gpt"],[class*="div-gpt"],
    [id^="div-ad-"],[id^="ad-slot-"],[id^="adslot"]{display:none!important}
  \`;
  if(!document.__novaAdCSS){
    document.__novaAdCSS = true;
    const s = document.createElement('style');
    s.textContent = css;
    (document.head||document.documentElement).appendChild(s);
  }

  function collapse(){
    // 1. Collapse elements whose ONLY visible text is an ad label (including nested)
    document.querySelectorAll('div,section,aside,article,p,span').forEach(el => {
      const t = el.textContent?.trim();
      if(!t || !AD_LABEL.test(t)) return;
      // Find the outermost ad-looking ancestor to collapse the whole unit
      let target = el;
      let cur = el.parentElement;
      for(let i=0;i<6&&cur;i++,cur=cur.parentElement){
        const cls = (cur.className||'').toString();
        const id  = (cur.id||'').toString();
        if(/ad|banner|reklam|sponsor|dfp|gpt|sticky|adhesion|slot/i.test(cls+id)){
          target = cur;
        }
      }
      target.style.setProperty('display','none','important');
    });

    // 2. Collapse iframes that failed to load (empty body)
    document.querySelectorAll('iframe').forEach(fr => {
      try {
        const doc = fr.contentDocument;
        if(!doc) return; // cross-origin, skip
        if(!doc.body?.innerHTML?.trim()){
          fr.style.setProperty('display','none','important');
        }
      } catch {}
    });

    // 3. AdSense units that weren't filled
    document.querySelectorAll('ins.adsbygoogle').forEach(el => {
      if(el.dataset.adStatus === 'unfilled' || !el.innerHTML.trim()){
        el.style.setProperty('display','none','important');
      }
    });

    // 4. Google Ad Manager slots — hide slot + collapse ancestor wrappers with no real content
    function getVisibleText(el){
      let t='';
      el.childNodes.forEach(n=>{
        if(n.nodeType===3) t+=n.textContent;
        else if(n.nodeType===1&&!['SCRIPT','STYLE','NOSCRIPT'].includes(n.tagName)) t+=getVisibleText(n);
      });
      return t.trim();
    }
    document.querySelectorAll('[id^="div-ad-"],[id^="ad-slot-"],[id^="adslot"],[id^="div-gpt-ad"]').forEach(el => {
      el.style.setProperty('display','none','important');
      let p = el.parentElement;
      for(let i=0;i<6&&p&&p!==document.body;i++,p=p.parentElement){
        const visText = getVisibleText(p);
        const otherVisible = [...p.children].filter(c=>c!==el&&!['SCRIPT','STYLE','NOSCRIPT'].includes(c.tagName)&&c.offsetHeight>0);
        if(!visText && otherVisible.length===0){
          p.style.setProperty('display','none','important');
        } else {
          break;
        }
      }
    });
  }

  collapse();
  [300,800,2000,5000].forEach(t => setTimeout(collapse, t));

  // Watch DOM for lazy-loaded ad slots
  if(typeof MutationObserver !== 'undefined'){
    let timer;
    const obs = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(collapse, 200); });
    obs.observe(document.documentElement, {childList:true, subtree:true, attributes:true, attributeFilter:['data-ad-status']});
  }
})();`;

// Called by main.cjs for each BrowserView webContents
function attachToView(webContents, tabId) {
  if (tabId) wcIdToTabId.set(webContents.id, tabId);
  const inject = async () => {
    if (!enabled || !blocker) return;
    try {
      const url = webContents.getURL();
      if (!url || url.startsWith('about:') || url.startsWith('chrome:')) return;
      const host = new URL(url).hostname;
      if (COSMETIC_SKIP_HOSTS.test(host)) return; // Skip pure search engine results
      if (disabledHosts.has(host.replace(/^www\./, ''))) return;

      // Get cosmetic filters + scriptlets for this page from the blocker engine
      // scriptlets are crucial for YouTube ad blocking (patch ytInitialPlayerResponse)
      const { active, scripts, styles } = blocker.getCosmeticsFilters({
        url,
        hostname: host,
        domain: host.split('.').slice(-2).join('.'),
        getBaseRules: true,
        getInjectionRules: true,  // scriptlets
        getExtendedRules: true,   // extended cosmetic rules
        getRulesFromDOM: false,
        getRulesFromHostname: true,
      });

      if (!active) return;
      if (styles) await webContents.insertCSS(styles).catch(() => {});
      // Inject scriptlets — these patch YouTube's player to remove ads before playback
      if (scripts?.length) {
        for (const script of scripts) {
          await webContents.executeJavaScript(`(function(){${script}})();`).catch(() => {});
        }
      }

      // Always inject generic ad-collapse (removes empty placeholders left after network blocking)
      await webContents.executeJavaScript(AD_COLLAPSE_SCRIPT).catch(() => {});
    } catch {}
  };

  const injectCollapse = async () => {
    if (!enabled) return;
    try {
      const url = webContents.getURL();
      if (!url || url.startsWith('about:') || url.startsWith('chrome:')) return;
      const host = new URL(url).hostname;
      if (disabledHosts.has(host.replace(/^www\./, ''))) return;
      await webContents.executeJavaScript(AD_COLLAPSE_SCRIPT).catch(() => {});
    } catch {}
  };

  // Track current page domain for third-party cookie checks
  const updatePageDomain = () => {
    try { wcPageDomain.set(webContents.id, registrableDomain(new URL(webContents.getURL()).hostname)); }
    catch {}
  };
  webContents.on('did-finish-load', updatePageDomain);
  webContents.on('did-navigate', updatePageDomain);

  // Reset per-tab stats on new page navigation
  webContents.on('did-navigate', () => {
    tabStats.delete(webContents.id);
    mainWindow?.webContents.send('privacy:tabStats', { wcId: webContents.id, blocked: 0, byDomain: {} });
  });

  // Inject on page load AND on navigation within SPA (YouTube is a SPA)
  webContents.on('did-finish-load', inject);
  webContents.on('did-frame-finish-load', (e, isMain) => { if (isMain) inject(); });
  // YouTube navigates via history.pushState — re-inject on URL change
  webContents.on('did-navigate-in-page', inject);

  // Ad-collapse runs always (independent of blocker being loaded) — hides empty placeholders
  webContents.on('did-finish-load', injectCollapse);
  webContents.on('did-navigate-in-page', injectCollapse);

  // Clean up per-tab maps when the tab is destroyed
  webContents.on('destroyed', () => {
    tabStats.delete(webContents.id);
    wcPageDomain.delete(webContents.id);
    wcIdToTabId.delete(webContents.id);
  });
}

// ── IPC handlers ────────────────────────────────────────────────────────────
ipcMain.handle('privacy:getStats', (event) => {
  if (!isTrustedSender(event)) return { blocked: 0, allowed: 0, byDomain: {}, enabled };
  return { ...stats, enabled };
});

ipcMain.handle('privacy:getTabStats', (event, { wcId }) => {
  if (!isTrustedSender(event)) return { blocked: 0, byDomain: [] };
  const ts = tabStats.get(wcId) || { blocked: 0, byDomain: {} };
  return {
    blocked: ts.blocked,
    byDomain: Object.entries(ts.byDomain)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 20)
      .map(([d, v]) => ({ domain: d, count: v.count, types: v.types })),
  };
});

ipcMain.handle('privacy:resetStats', (event) => {
  if (!isTrustedSender(event)) return { ok: false };
  stats.blocked = 0; stats.allowed = 0; stats.byDomain = {};
  broadcastStats();
  return { ok: true };
});

ipcMain.handle('privacy:setEnabled', (event, { value }) => {
  if (!isTrustedSender(event)) return { ok: false };
  enabled = !!value;
  broadcastStats();
  return { ok: true };
});

ipcMain.handle('privacy:disableForSite', (event, { host }) => {
  if (!isTrustedSender(event)) return { ok: false };
  if (host) disabledHosts.add(host);
  return { ok: true };
});

ipcMain.handle('privacy:enableForSite', (event, { host }) => {
  if (!isTrustedSender(event)) return { ok: false };
  if (host) disabledHosts.delete(host);
  return { ok: true };
});

ipcMain.handle('privacy:getDisabledSites', (event) => {
  if (!isTrustedSender(event)) return [];
  return [...disabledHosts];
});

// Update filter lists (from React UI only)
ipcMain.handle('privacy:updateFilters', async (event) => {
  if (!isTrustedSender(event)) return { ok: false };
  const cacheDir = path.join(app.getPath('userData'), 'nova-blocker');
  const cachePath = path.join(cacheDir, 'engine.bin');
  try { fs.unlinkSync(cachePath); } catch {}
  blocker = null;

  const urls = getEnabledUrls();
  const total = urls.length;
  mainWindow?.webContents.send('privacy:updateProgress', { done: 0, total, status: 'start' });

  try {
    blocker = await buildBlocker(urls, (done, total, url) => {
      const name = url.split('/').pop().replace('.txt','').substring(0, 30);
      mainWindow?.webContents.send('privacy:updateProgress', { done, total, name });
    });
    mainWindow?.webContents.send('privacy:updateProgress', { done: total, total, status: 'done' });
    console.log(`✅ NovaOS Blocker: updated ${urls.length} filter lists`);
    return { ok: true, count: urls.length };
  } catch (err) {
    mainWindow?.webContents.send('privacy:updateProgress', { status: 'error', error: err.message });
    return { ok: false, error: err.message };
  }
});

// Called by main.cjs did-fail-load.
// Returns the original http:// URL if wcId+httpsUrl was our redirect and not expired; null otherwise.
// Consumes the entry — will not match again for the same tab+URL.
function consumeHttpsOnlyRedirect(wcId, httpsUrl) {
  const inner = httpsOnlyRedirected.get(wcId);
  if (!inner) return null;
  const entry = inner.get(httpsUrl);
  if (!entry) return null;
  inner.delete(httpsUrl);
  if (inner.size === 0) httpsOnlyRedirected.delete(wcId);
  if (Date.now() - entry.at > 30_000) return null; // 30 s expiry
  return entry.httpUrl;
}

module.exports = { setup, attachToView, getStats: () => ({ ...stats, enabled }), consumeHttpsOnlyRedirect };
