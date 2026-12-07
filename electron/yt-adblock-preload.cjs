// NovaOS YouTube Ad Blocker — session preload (runs BEFORE page scripts)
// Uses webFrame.executeJavaScriptInIsolatedWorld(0) to inject into main world

if (!location.hostname.includes('youtube.com')) return;

const { webFrame } = require('electron');

const MAIN_WORLD_PATCH = `
(function novaYTBlock() {
  if (window.__novaYTBlock) return;
  window.__novaYTBlock = true;

  function stripAds(json) {
    if (!json || typeof json !== 'object') return json;
    delete json.adPlacements;
    delete json.playerAds;
    delete json.adSlots;
    if (json.streamingData) delete json.streamingData.adTagMacros;
    return json;
  }

  // Patch fetch — intercepts YouTube player API responses
  const _fetch = window.fetch;
  window.fetch = async function(...args) {
    const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '');
    const res = await _fetch.apply(this, args);
    if (url.includes('/youtubei/v1/player') || url.includes('/youtubei/v1/next')) {
      try {
        const clone = res.clone();
        const json = await clone.json();
        return new Response(JSON.stringify(stripAds(json)), {
          status: res.status, statusText: res.statusText, headers: res.headers
        });
      } catch {}
    }
    return res;
  };

  // Patch XHR — older YouTube player requests
  const _open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(m, url, ...r) {
    this._novaUrl = url || '';
    return _open.apply(this, [m, url, ...r]);
  };
  const _send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function(...a) {
    if (this._novaUrl?.includes('/youtubei/v1/player')) {
      const self = this;
      const origDesc = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, 'responseText');
      this.addEventListener('readystatechange', function() {
        if (self.readyState === 4) {
          try {
            const json = JSON.parse(self.responseText);
            const cleaned = JSON.stringify(stripAds(json));
            Object.defineProperty(self, 'responseText', { value: cleaned, configurable: true });
            Object.defineProperty(self, 'response', { value: cleaned, configurable: true });
          } catch {}
        }
      });
    }
    return _send.apply(this, a);
  };

  // Hide ads via CSS injected into DOM immediately
  const style = document.createElement('style');
  style.id = 'nova-yt-adblock';
  style.textContent = \`
    .ytp-ad-player-overlay, .ytp-ad-overlay-container,
    .ytp-ad-text-overlay, .ytp-ad-module,
    ytd-ad-slot-renderer, ytd-banner-promo-renderer,
    ytd-statement-banner-renderer, ytd-in-feed-ad-layout-renderer,
    #masthead-ad, .ytd-display-ad-renderer,
    tp-yt-paper-dialog[aria-label*="ponzor"] { display: none !important; }
    .ad-showing video { display: none !important; }
  \`;
  (document.head || document.documentElement).appendChild(style);

  // Auto-click skip button + hide ad overlay
  function handleAds() {
    const skip = document.querySelector('.ytp-skip-ad-button, .ytp-ad-skip-button, .ytp-ad-skip-button-modern');
    if (skip) { skip.click(); return; }

    const adOverlay = document.querySelector('.ytp-ad-player-overlay-instream-info');
    if (adOverlay) {
      const video = document.querySelector('video');
      if (video) {
        video.muted = true;
        video.playbackRate = 16;
      }
    }
  }

  setInterval(handleAds, 300);
  new MutationObserver(handleAds).observe(document.documentElement, { childList: true, subtree: true });
})();
`;

// Inject into the MAIN world (worldId 0) — this is where YouTube's JS runs
webFrame.executeJavaScriptInIsolatedWorld(0, [{ code: MAIN_WORLD_PATCH }]);
