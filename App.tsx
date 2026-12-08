
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { LanguageProvider } from './LanguageContext';
import { getTranslations } from './i18n';
import { Tab, BookmarkItem, Bookmark, BookmarkFolder, PrivacySettings, SiteSecurityStats } from './types';
import { INITIAL_TABS, ICONS } from './constants';
import AddressBar from './components/AddressBar';
import AIAssistant from './components/AIAssistant';
import SettingsModal from './components/SettingsModal';
import BookmarksModal from './components/BookmarksModal';
import DevTools from './components/DevTools';
import VaultModal from './components/VaultModal';
import ControlCenter from './components/ControlCenter';
import HistoryModal, { HistoryEntry } from './components/HistoryModal';
import DownloadManager, { Download } from './components/DownloadManager';
import BlockedPopover from './components/BlockedPopover';
import CookiesModal from './components/CookiesModal';
import * as ipcTabs from './services/ipcBridge';

const App: React.FC = () => {
  const [tabs, setTabs] = useState<Tab[]>(INITIAL_TABS);
  const [activeTabId, setActiveTabId] = useState<string>(INITIAL_TABS[0].id);
  const contentAreaRef = useRef<HTMLDivElement>(null);
  const [showAISidebar, setShowAISidebar] = useState(false);
  const [showDevTools, setShowDevTools] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isBookmarksOpen, setIsBookmarksOpen] = useState(false);
  const [isVaultOpen, setIsVaultOpen] = useState(false);
  const [isControlCenterOpen, setIsControlCenterOpen] = useState(false);
  const [isReaderMode, setIsReaderMode] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [isEcoMode, setIsEcoMode] = useState(false);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [blockedCount, setBlockedCount] = useState(0);
  const [tabWcIds, setTabWcIds] = useState<Record<string, number>>({});
  const [tabBlockedStats, setTabBlockedStats] = useState<Record<number, { blocked: number; byDomain: { domain: string; count: number; types: string[] }[] }>>({});
  const [showBlockedPopover, setShowBlockedPopover] = useState(false);
  const [showQuickLinks, setShowQuickLinks] = useState(true);
  const [showWelcome, setShowWelcome] = useState(true);
  const [quickLinks, setQuickLinks] = useState([
    { id: '1', name: 'Google',    url: 'https://google.com',    icon: 'G' },
    { id: '2', name: 'YouTube',   url: 'https://youtube.com',   icon: 'Y' },
    { id: '3', name: 'GitHub',    url: 'https://github.com',    icon: 'G' },
    { id: '4', name: 'Wikipedia', url: 'https://wikipedia.org', icon: 'W' },
  ]);
  const [homepage, setHomepage] = useState('nova://home');
  const [searchEngine, setSearchEngine] = useState('google');
  const [blockingEnabled, setBlockingEnabled] = useState(true);
  const [allowedDomains, setAllowedDomains] = useState<Set<string>>(new Set());
  const [isCookiesOpen, setIsCookiesOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isDownloadsOpen, setIsDownloadsOpen] = useState(false);
  const [browsingHistory, setBrowsingHistory] = useState<HistoryEntry[]>(() => {
    try {
      const data = JSON.parse(localStorage.getItem('nova_history_v1') || '[]');
      return Array.isArray(data) ? data : [];
    } catch { return []; }
  });
  const [downloads, setDownloads] = useState<Download[]>([]);
  const addressBarRef = useRef<HTMLInputElement>(null);

  // Privacy Engine State
  const [privacySettings, setPrivacySettings] = useState<PrivacySettings>({
    adBlockEnabled: true,
    trackerBlockEnabled: true,
    cookieBlockEnabled: true,
    globalShieldsUp: true
  });

  const [siteStats, setSiteStats] = useState<Record<string, SiteSecurityStats>>({});

  interface AutofillEntry { id: string; username: string; domain: string; }
  interface AutofillPrompt { domain: string; tabId: string; entries: AutofillEntry[]; singleMatch: boolean; }
  const [autofillPrompt, setAutofillPrompt] = useState<AutofillPrompt | null>(null);

  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('nova_theme') === 'dark';
  });

  const [language, setLanguage] = useState<string>(() => {
    return localStorage.getItem('nova_language') || 'sk';
  });
  const T = getTranslations(language);

  const [history, setHistory] = useState<Record<string, string[]>>({ 'default': ['nova://home'] });
  const [historyIndex, setHistoryIndex] = useState<Record<string, number>>({ 'default': 0 });
  
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>(() => {
    const saved = localStorage.getItem('nova_bookmarks_v2');
    if (saved) return JSON.parse(saved);
    return [];
  });

  useEffect(() => {
    localStorage.setItem('nova_bookmarks_v2', JSON.stringify(bookmarks));
  }, [bookmarks]);

  useEffect(() => {
    if (isDarkMode) {
      document.body.classList.add('dark');
      localStorage.setItem('nova_theme', 'dark');
    } else {
      document.body.classList.remove('dark');
      localStorage.setItem('nova_theme', 'light');
    }
  }, [isDarkMode]);

  // ── Autofill confirmation listener ───────────────────────────────────────────
  useEffect(() => {
    const nova = (window as any).nova;
    if (!nova?.vault?.onAutofillAvailable) return;
    const cb = (data: AutofillPrompt) => setAutofillPrompt(data);
    nova.vault.onAutofillAvailable(cb);
    return () => nova.vault.offAutofillAvailable?.(cb);
  }, []);

  // ── Load settings on startup ──────────────────────────────────
  useEffect(() => {
    const nova = (window as any).nova;
    if (!nova?.settings) return;
    nova.settings.getAll().then((s: Record<string, unknown>) => {
      if (s.quickLinks)    setQuickLinks(s.quickLinks as typeof quickLinks);
      if (s.homepage)      setHomepage(s.homepage as string);
      if (s.searchEngine)  setSearchEngine(s.searchEngine as string);
      if (s.darkMode !== undefined) setIsDarkMode(s.darkMode as boolean);
      if (s.showQuickLinks !== undefined) setShowQuickLinks(s.showQuickLinks as boolean);
      if (s.showWelcome !== undefined) setShowWelcome(s.showWelcome as boolean);
      if (s.language) { setLanguage(s.language as string); localStorage.setItem('nova_language', s.language as string); }
    });
  }, []);

  // ── Hide BrowserView when any modal is open (native layer overlaps React UI) ──
  useEffect(() => {
    const nova = (window as any).nova;
    if (!nova?.layout) return;
    const anyOpen = isSettingsOpen || isVaultOpen || showAISidebar || isHistoryOpen || isDownloadsOpen;
    if (anyOpen) nova.layout.hideView();
    else         nova.layout.showView();
  }, [isSettingsOpen, isVaultOpen, showAISidebar, isHistoryOpen, isDownloadsOpen]);

  // ── Privacy stats listener ─────────────────────────────────────
  useEffect(() => {
    if (!(window as any).nova?.privacy) return;
    const cb = (data: { blocked: number; enabled: boolean }) => {
      setBlockedCount(data.blocked);
      setBlockingEnabled(data.enabled);
    };
    const tabCb = (data: { wcId: number; blocked: number; byDomain: { domain: string; count: number; types: string[] }[] }) => {
      setTabBlockedStats(prev => ({ ...prev, [data.wcId]: { blocked: data.blocked, byDomain: data.byDomain } }));
    };
    (window as any).nova.privacy.onStats(cb);
    (window as any).nova.privacy.onTabStats(tabCb);
    (window as any).nova.privacy.getStats().then((s: any) => {
      if (s) { setBlockedCount(s.blocked); setBlockingEnabled(s.enabled !== false); }
    });
    return () => {
      (window as any).nova.privacy.offStats(cb);
      (window as any).nova.privacy.offTabStats(tabCb);
    };
  }, []);

  const allowDomain = async (domain: string) => {
    if (!(window as any).nova?.privacy) return;
    try {
      if (allowedDomains.has(domain)) {
        await (window as any).nova.privacy.disableForSite(domain);
        setAllowedDomains(prev => { const s = new Set(prev); s.delete(domain); return s; });
      } else {
        await (window as any).nova.privacy.enableForSite(domain);
        setAllowedDomains(prev => new Set([...prev, domain]));
      }
    } catch {}
  };

  const toggleBlockingForSite = async () => {
    if (!(window as any).nova?.privacy) return;
    try {
      const host = new URL(activeTab.url).hostname.replace(/^www\./, '');
      if (blockingEnabled) {
        await (window as any).nova.privacy.disableForSite(host);
        setBlockingEnabled(false);
      } else {
        await (window as any).nova.privacy.enableForSite(host);
        setBlockingEnabled(true);
      }
      // Reload page so ads appear/disappear immediately
      await (window as any).nova.tabs.reload(activeTabId);
    } catch {}
  };

  // ── Persist history ───────────────────────────────────────────
  useEffect(() => {
    localStorage.setItem('nova_history_v1', JSON.stringify(browsingHistory.slice(0, 500)));
  }, [browsingHistory]);

  // ── Favicon listener — update tabs + history entries ─────────
  useEffect(() => {
    if (!(window as any).nova?.tabs?.onFavicon) return;
    const cb = (data: { tabId: string; favicon: string }) => {
      setTabs(prev => {
        const updated = prev.map(t => t.id === data.tabId ? { ...t, favicon: data.favicon } : t);
        // Update history entries for this tab's current URL
        const tab = updated.find(t => t.id === data.tabId);
        if (tab?.url && tab.url !== 'nova://home') {
          setBrowsingHistory(h => h.map(e => e.url === tab.url ? { ...e, favicon: data.favicon } : e));
        }
        return updated;
      });
    };
    (window as any).nova.tabs.onFavicon(cb);
    return () => { (window as any).nova.tabs.offFavicon?.(cb); };
  }, []);

  // ── Sync real page title into browsing history ────────────────
  useEffect(() => {
    // When active tab gets a real title from BrowserView, update the history entry
    const tab = tabs.find(t => t.id === activeTabId);
    if (!tab || !tab.url || tab.url === 'nova://home') return;
    if (!tab.title || tab.title === tab.url.replace('https://', '').replace('www.', '').split('/')[0]) return;
    setBrowsingHistory(prev => {
      const idx = prev.findIndex(e => e.url === tab.url);
      if (idx === -1 || prev[idx].title === tab.title) return prev;
      const updated = [...prev];
      updated[idx] = { ...updated[idx], title: tab.title };
      return updated;
    });
  }, [tabs, activeTabId]);

  // ── Open-new-tab from BrowserView links ───────────────────────
  useEffect(() => {
    if (!(window as any).nova?.tabs?.onOpenNew) return;
    const cb = (data: { url: string }) => { addNewTab(data.url); };
    (window as any).nova.tabs.onOpenNew(cb);
    return () => { (window as any).nova.tabs.offOpenNew?.(cb); };
  }, []);

  // ── Downloads ─────────────────────────────────────────────────
  useEffect(() => {
    if (!(window as any).nova?.downloads) return;
    const onProgress = (data: { url: string; filename: string; received: number; total: number; state: string }) => {
      setDownloads(prev => {
        const existing = prev.find(d => d.url === data.url);
        if (existing) return prev.map(d => d.url === data.url ? { ...d, ...data, state: data.state as any } : d);
        return [...prev, { id: data.url, startedAt: Date.now(), ...data, state: data.state as any }];
      });
    };
    const onDone = (data: { url: string; filename: string; path: string; state: string }) => {
      setDownloads(prev => prev.map(d => d.url === data.url ? { ...d, ...data, state: data.state as any } : d));
      if (data.state === 'completed') setIsDownloadsOpen(true);
    };
    (window as any).nova.downloads.onProgress(onProgress);
    (window as any).nova.downloads.onDone(onDone);
    return () => {
      (window as any).nova.downloads.offProgress?.(onProgress);
      (window as any).nova.downloads.offDone?.(onDone);
    };
  }, []);

  // ── Keyboard shortcuts ────────────────────────────────────────
  useEffect(() => {
    if (!(window as any).nova?.shortcuts) return;
    const s = (window as any).nova.shortcuts;
    s.onNewTab(() => addNewTab());
    s.onCloseTab(() => { const t = tabs.find(t => t.id === activeTabId); if (t) closeTab(t.id, new MouseEvent('click') as any); });
    s.onReload(() => (window as any).nova.tabs.reload(activeTabId));
    s.onHardReload(() => (window as any).nova.tabs.hardReload(activeTabId));
    s.onFocusAddress(() => { document.querySelector<HTMLInputElement>('[data-address-bar]')?.focus(); });
    s.onBack(() => (window as any).nova.tabs.back(activeTabId));
    s.onForward(() => (window as any).nova.tabs.forward(activeTabId));
    s.onHistory(() => setIsHistoryOpen(true));
    s.onBookmark(() => setIsBookmarksOpen(true));
    s.onDevTools(() => (window as any).nova?.page?.openDevTools(activeTabId));
    s.onViewSource(() => (window as any).nova?.page?.viewSource(activeTabId));
    s.onScreenshot(() => (window as any).nova?.page?.screenshot(activeTabId));
  }, [activeTabId, tabs]);

  // ── BrowserView lifecycle ──────────────────────────────────────
  // Create initial tab in Electron on mount
  useEffect(() => {
    const initId = INITIAL_TABS[0].id;
    ipcTabs.tabs.create(initId).then(() => ipcTabs.tabs.activate(initId));

    // Listen for real URL / title updates from BrowserView
    const handleNav = (data: { tabId: string; url: string; canGoBack: boolean; canGoForward: boolean; isLoading: boolean; wcId?: number }) => {
      setTabs(prev => prev.map(t => t.id === data.tabId ? {
        ...t,
        url: data.url || t.url,
        isLoading: data.isLoading,
      } : t));
      if (data.wcId) {
        setTabWcIds(prev => ({ ...prev, [data.tabId]: data.wcId! }));
      }
    };
    const handleTitle = (data: { tabId: string; title: string }) => {
      setTabs(prev => prev.map(t => t.id === data.tabId ? { ...t, title: data.title } : t));
    };
    ipcTabs.tabs.onNav(handleNav);
    ipcTabs.tabs.onTitle(handleTitle);
    return () => {
      ipcTabs.tabs.offNav(handleNav);
      ipcTabs.tabs.offTitle(handleTitle);
    };
  }, []);

  // Activate BrowserView when switching tabs
  useEffect(() => {
    ipcTabs.tabs.activate(activeTabId);
  }, [activeTabId]);

  // Keep BrowserView bounds in sync with the content area div
  useEffect(() => {
    const sendBounds = () => {
      if (!contentAreaRef.current) return;
      const r = contentAreaRef.current.getBoundingClientRect();
      ipcTabs.layout.setBounds({
        x: Math.round(r.x),
        y: Math.round(r.y),
        width: Math.round(r.width),
        height: Math.round(r.height),
      });
    };
    const ro = new ResizeObserver(sendBounds);
    if (contentAreaRef.current) ro.observe(contentAreaRef.current);
    window.addEventListener('resize', sendBounds);
    sendBounds();
    return () => { ro.disconnect(); window.removeEventListener('resize', sendBounds); };
  }, []);

  const activeTab = tabs.find(t => t.id === activeTabId) || tabs[0];

  const EMPTY_STATS: SiteSecurityStats = { adsBlocked: 0, trackersBlocked: 0, cookiesBlocked: 0, threatsDetected: 0, blockedList: [] };
  const activeSecurityStats = siteStats[activeTab.url] || EMPTY_STATS;

  const togglePrivacySetting = (key: keyof PrivacySettings) => {
    setPrivacySettings(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const updateTab = useCallback((id: string, updates: Partial<Tab>) => {
    setTabs(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
  }, []);

  const navigateTo = useCallback(async (url: string, addToHistory: boolean = true) => {
    setIsReaderMode(false);
    const title = url === 'nova://home' ? 'Nová karta' : url.replace('https://', '').replace('www.', '').split('/')[0];

    updateTab(activeTabId, { url, title, isLoading: true });

    if (addToHistory) {
      setHistory(prev => {
        const tabHistory = prev[activeTabId] || [];
        const currentIdx = historyIndex[activeTabId] || 0;
        const newHistory = tabHistory.slice(0, currentIdx + 1);
        newHistory.push(url);
        return { ...prev, [activeTabId]: newHistory };
      });
      setHistoryIndex(prev => ({ ...prev, [activeTabId]: (prev[activeTabId] || 0) + 1 }));

      // Add to global browsing history
      if (url !== 'nova://home') {
        let faviconUrl: string | undefined;
        try {
          const domain = new URL(url).hostname;
          faviconUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
        } catch {}
        const entry: HistoryEntry = {
          id: `${Date.now()}-${Math.random()}`,
          url,
          title,
          favicon: faviconUrl,
          visitedAt: Date.now(),
        };
        setBrowsingHistory(prev => [entry, ...prev.filter(e => e.url !== url)].slice(0, 500));
      }
    }

    if (url !== 'nova://home') {
      try {
        await ipcTabs.tabs.navigate(activeTabId, url);
      } catch {}
    }

    setTimeout(() => updateTab(activeTabId, { isLoading: false }), 800);
  }, [activeTabId, historyIndex, updateTab, siteStats]);

  const handleAISummarize = async () => {
    if (activeTab.url === 'nova://home') return;
    setSummaryLoading(true);
    setShowAISidebar(true);
    window.dispatchEvent(new CustomEvent('nova_ai_summary', {
      detail: { url: activeTab.url, title: activeTab.title }
    }));
    setSummaryLoading(false);
  };

  const goBack = useCallback(() => {
    const currentIdx = historyIndex[activeTabId] || 0;
    if (currentIdx > 0) {
      const prevUrl = history[activeTabId][currentIdx - 1];
      setHistoryIndex(prev => ({ ...prev, [activeTabId]: currentIdx - 1 }));
      navigateTo(prevUrl, false);
    }
  }, [activeTabId, historyIndex, history, navigateTo]);

  const goForward = useCallback(() => {
    const currentIdx = historyIndex[activeTabId] || 0;
    const tabHistory = history[activeTabId] || [];
    if (currentIdx < tabHistory.length - 1) {
      const nextUrl = tabHistory[currentIdx + 1];
      setHistoryIndex(prev => ({ ...prev, [activeTabId]: currentIdx + 1 }));
      navigateTo(nextUrl, false);
    }
  }, [activeTabId, historyIndex, history, navigateTo]);

  const goHome = useCallback(() => {
    const target = homepage && homepage !== 'nova://home' ? homepage : 'nova://home';
    navigateTo(target.startsWith('http') ? target : `https://${target}`);
  }, [navigateTo, homepage]);

  const addNewTab = useCallback((url?: string) => {
    const newId = `tab-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
    const startUrl = url || 'nova://home';
    const newTab: Tab = {
      id: newId,
      title: startUrl === 'nova://home' ? 'Nová karta' : startUrl,
      url: startUrl,
      isLoading: startUrl !== 'nova://home',
    };
    setTabs(prev => [...prev, newTab]);
    setHistory(prev => ({ ...prev, [newId]: [startUrl] }));
    setHistoryIndex(prev => ({ ...prev, [newId]: 0 }));
    setActiveTabId(newId);
    ipcTabs.tabs.create(newId, startUrl !== 'nova://home' ? startUrl : undefined);
  }, []);

  const closeTab = useCallback((id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (tabs.length === 1) {
        goHome();
        return;
    }
    ipcTabs.tabs.close(id);
    setTabs(prev => {
      const filtered = prev.filter(t => t.id !== id);
      if (activeTabId === id) {
        const currentIndex = prev.findIndex(t => t.id === id);
        const nextActive = filtered[currentIndex] || filtered[filtered.length - 1];
        setActiveTabId(nextActive.id);
      }
      return filtered;
    });
  }, [tabs.length, activeTabId, goHome]);

  return (
    <LanguageProvider lang={language}>
    <div className={`h-screen w-screen flex flex-col p-2 sm:p-4 gap-2 overflow-hidden relative transition-all duration-700
      ${isDarkMode ? 'bg-black text-white' : 'bg-[#f5f5f7] text-gray-900'}
      ${isFocusMode ? 'scale-[0.98] rounded-[3rem] shadow-[0_0_100px_rgba(0,0,0,0.5)]' : ''}`}>
      
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        isDarkMode={isDarkMode}
        onSettingsChange={(key, value) => {
          if (key === 'quickLinks') setQuickLinks(value as typeof quickLinks);
          if (key === 'homepage')   setHomepage(value as string);
          if (key === 'darkMode')   setIsDarkMode(value as boolean);
          if (key === 'language')   { setLanguage(value as string); localStorage.setItem('nova_language', value as string); }
        }}
      />
      <VaultModal isOpen={isVaultOpen} onClose={() => setIsVaultOpen(false)} isDarkMode={isDarkMode} />

      {/* ── Autofill confirmation prompt ─── */}
      {autofillPrompt && (
        <div className="fixed bottom-10 right-4 z-50 w-80 bg-black/80 backdrop-blur-xl border border-white/20 rounded-2xl shadow-2xl p-4 animate-in slide-in-from-bottom-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-blue-500/20 flex items-center justify-center text-lg flex-shrink-0">🔑</div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white">{T.fillPassword}</p>
              <p className="text-xs text-white/50 truncate">{autofillPrompt.domain}</p>
            </div>
            <button onClick={() => setAutofillPrompt(null)} className="text-white/30 hover:text-white text-xl leading-none">×</button>
          </div>
          <div className="mt-3 space-y-1 max-h-32 overflow-y-auto">
            {autofillPrompt.entries.map(e => (
              <button
                key={e.id}
                onClick={async () => {
                  const nova = (window as any).nova;
                  try {
                    // Send only entryId — main process retrieves password from vault
                    await nova.autofill.fill(autofillPrompt.tabId, e.id);
                  } catch {}
                  setAutofillPrompt(null);
                }}
                className="w-full text-left px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 transition-colors"
              >
                <p className="text-sm text-white font-mono truncate">{e.username}</p>
                <p className="text-xs text-white/40 truncate">{e.domain}</p>
              </button>
            ))}
          </div>
          <button
            onClick={() => setAutofillPrompt(null)}
            className="mt-3 w-full py-2 text-sm text-white/50 hover:text-white bg-white/5 hover:bg-white/10 rounded-xl transition-colors"
          >
            {T.cancel}
          </button>
        </div>
      )}

      <BookmarksModal
        isOpen={isBookmarksOpen} 
        onClose={() => setIsBookmarksOpen(false)} 
        bookmarks={bookmarks}
        onNavigate={navigateTo}
        onUpdateBookmarks={setBookmarks}
        isDarkMode={isDarkMode}
      />
      
      <div className="flex flex-col gap-2">
        {/* mac-drag-region = celá tab lišta je drag area, tlačidlá sú no-drag */}
        {/* pl-20 = miesto pre macOS traffic lights (červená/žltá/zelená gombíky) */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-1 px-4 pl-20 mac-drag-region">
          {tabs.map(tab => (
            <div
              key={tab.id}
              onClick={() => setActiveTabId(tab.id)}
              className={`group relative flex items-center min-w-[140px] max-w-[220px] h-10 px-3 rounded-[1.25rem] cursor-default tab-transition select-none border transition-all
                ${activeTabId === tab.id 
                  ? `${isDarkMode ? 'dark-glass' : 'glass'} shadow-lg border-white/60 z-10` 
                  : 'hover:bg-white/10 border-transparent hover:scale-[1.02] hover:shadow-md'}`}
            >
              <div className="w-4 h-4 mr-2 flex-shrink-0">
                 {tab.isLoading ? (
                    <div className="w-full h-full border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                 ) : tab.favicon ? (
                    <img src={tab.favicon} className="w-full h-full rounded-sm object-contain" onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                 ) : (
                    <div className={`w-full h-full rounded-[4px] ${isDarkMode ? 'bg-gray-600' : 'bg-gray-200'}`} />
                 )}
              </div>
              <span className={`flex-1 text-xs font-semibold truncate ${isDarkMode ? 'text-gray-200' : 'text-gray-700'}`}>{tab.title}</span>
              <button 
                onClick={(e) => closeTab(tab.id, e)}
                className={`opacity-0 group-hover:opacity-100 ml-2 p-1 rounded-lg transition-all ${isDarkMode ? 'hover:bg-white/10' : 'hover:bg-black/10'}`}
              >
                <ICONS.Close />
              </button>
            </div>
          ))}
          <button onClick={() => addNewTab()} className={`p-2 rounded-[1.25rem] transition-all ml-2 flex-shrink-0 ${isDarkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-white/50 text-gray-600'}`}>
            <ICONS.Add />
          </button>

        </div>

        <div className={`${isDarkMode ? 'dark-glass' : 'glass'} rounded-[2rem] py-0 shadow-sm border border-white/50`}>
          <AddressBar 
            url={activeTab.url} 
            onNavigate={navigateTo} 
            onHome={goHome}
            onSettings={() => setIsSettingsOpen(true)}
            onBack={goBack}
            onForward={goForward}
            onReload={() => (window as any).nova?.tabs.reload(activeTabId)}
            onHardReload={() => (window as any).nova?.tabs.hardReload(activeTabId)}
            onReaderToggle={() => setIsReaderMode(!isReaderMode)}
            onBookmarkToggle={() => setIsBookmarksOpen(true)}
            onAIToggle={() => setShowAISidebar(!showAISidebar)}
            onThemeToggle={() => setIsDarkMode(!isDarkMode)}
            onDevToolsToggle={() => setShowDevTools(!showDevTools)}
            onVaultToggle={() => setIsVaultOpen(!isVaultOpen)}
            onControlCenterToggle={() => setIsControlCenterOpen(!isControlCenterOpen)}
            onAISummarize={handleAISummarize}
            onTogglePrivacySetting={togglePrivacySetting}
            privacySettings={privacySettings}
            securityStats={activeSecurityStats}
            isReaderActive={isReaderMode}
            isAIActive={showAISidebar}
            isBookmarked={false}
            isDarkMode={isDarkMode}
            isDevToolsActive={showDevTools}
            isLoading={activeTab.isLoading || summaryLoading}
            canGoBack={(historyIndex[activeTabId] || 0) > 0}
            canGoForward={(historyIndex[activeTabId] || 0) < (history[activeTabId]?.length || 0) - 1}
            searchEngine={searchEngine}
            pageBlockedCount={(() => { const wcId = tabWcIds[activeTabId]; return wcId ? (tabBlockedStats[wcId]?.blocked ?? 0) : 0; })()}
            pageBlockedList={(() => { const wcId = tabWcIds[activeTabId]; return wcId ? (tabBlockedStats[wcId]?.byDomain ?? []) : []; })()}
          />
        </div>
      </div>

      <div className="flex-1 flex flex-col gap-4 overflow-hidden relative px-4">
        <div className="flex-1 flex gap-4 overflow-hidden">
          {/* Content area — BrowserView renders here via Electron IPC */}
          <div
            ref={contentAreaRef}
            className={`flex-1 ${isDarkMode ? 'dark-glass shadow-[0_32px_64px_-16px_rgba(0,0,0,0.8)]' : 'glass shadow-2xl'} rounded-[3rem] overflow-hidden transition-all duration-700 border border-white/20 flex flex-col`}
          >
            {activeTab.url === 'nova://home' ? (
              /* Home page — rendered by React when no real site loaded */
              <div className={`flex-1 flex flex-col items-center justify-start p-8 overflow-y-auto no-scrollbar ${isDarkMode ? 'bg-black/80' : 'bg-[#f5f5f7]/90'}`}>
                {showWelcome && (
                  <div className="mt-16 mb-12 flex flex-col items-center animate-fade-in">
                    <div className="w-24 h-24 mb-6 bg-gradient-to-br from-blue-500 via-indigo-500 to-purple-600 rounded-[2.5rem] flex items-center justify-center shadow-2xl ring-4 ring-white/10">
                      <div className="text-white scale-[1.5]"><ICONS.Home /></div>
                    </div>
                    <h1 className="text-5xl font-extrabold tracking-tight">NovaOS <span className="text-blue-600">Pro</span></h1>
                    <p className="mt-4 font-semibold text-xl opacity-40">{T.tagline}</p>
                  </div>
                )}
                {showQuickLinks && (
                <div className={`w-full max-w-4xl grid gap-6 px-4 ${!showWelcome ? 'mt-16' : ''} ${quickLinks.length <= 4 ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-2 md:grid-cols-4 lg:grid-cols-5'}`}>
                  {quickLinks.map(site => (
                    <button
                      key={site.id}
                      onClick={() => navigateTo(site.url)}
                      className={`${isDarkMode ? 'dark-glass hover:bg-white/10' : 'glass hover:bg-white'} glass-hover flex flex-col items-center gap-4 p-8 rounded-[2.5rem] transition-all border border-white/20 shadow-lg`}
                    >
                      <div className="w-14 h-14 bg-gradient-to-br from-gray-100 to-gray-200 rounded-[1.25rem] flex items-center justify-center font-black text-xl">{site.icon || site.name[0]}</div>
                      <span className="text-sm font-bold opacity-60 uppercase tracking-widest">{site.name}</span>
                    </button>
                  ))}
                  {/* Tlačidlo na pridanie skratky */}
                  <button
                    onClick={() => setIsSettingsOpen(true)}
                    className={`${isDarkMode ? 'dark-glass hover:bg-white/10' : 'glass hover:bg-white/60'} flex flex-col items-center gap-4 p-8 rounded-[2.5rem] transition-all border border-dashed border-white/20 shadow-lg opacity-40 hover:opacity-70`}
                  >
                    <div className="w-14 h-14 rounded-[1.25rem] flex items-center justify-center text-2xl">+</div>
                    <span className="text-sm font-bold uppercase tracking-widest">{T.addQuickLink}</span>
                  </button>
                </div>
                )}
              </div>
            ) : (
              /* Real website — BrowserView occupies this space via Electron */
              <div className="flex-1 w-full h-full" style={{ background: 'transparent' }} />
            )}
          </div>

          {showAISidebar && (
            <div className="w-[400px] h-full animate-in slide-in-from-right duration-500">
              <AIAssistant />
            </div>
          )}

          {isControlCenterOpen && (
            <div className="w-80 h-full animate-in slide-in-from-right duration-300 flex-shrink-0">
              <ControlCenter
                isOpen={isControlCenterOpen}
                onClose={() => setIsControlCenterOpen(false)}
                isDarkMode={isDarkMode}
                isFocusMode={isFocusMode}
                onToggleFocus={() => setIsFocusMode(!isFocusMode)}
                isEcoMode={isEcoMode}
                onToggleEco={() => setIsEcoMode(!isEcoMode)}
                privacySettings={privacySettings}
                onTogglePrivacy={togglePrivacySetting}
                blockingEnabled={blockingEnabled}
                onToggleBlocking={toggleBlockingForSite}
                pageBlockedCount={(() => { const wcId = tabWcIds[activeTabId]; return wcId ? (tabBlockedStats[wcId]?.blocked ?? 0) : 0; })()}
                pageBlockedList={(() => { const wcId = tabWcIds[activeTabId]; return wcId ? (tabBlockedStats[wcId]?.byDomain ?? []) : []; })()}
                onAllowDomain={allowDomain}
                allowedDomains={allowedDomains}
              />
            </div>
          )}
        </div>

        {showDevTools && (
          <div className="h-[35%] w-full">
            <DevTools activeTab={activeTab} onClose={() => setShowDevTools(false)} isDarkMode={isDarkMode} />
          </div>
        )}
      </div>

      <div className={`flex justify-between items-center px-6 py-1.5 text-[9px] font-black uppercase tracking-[0.15em] rounded-full mx-4 mb-2 ${isDarkMode ? 'bg-white/5 text-gray-500' : 'bg-black/5 text-gray-400'}`}>
        <div className="flex items-center gap-5">
            <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-green-500"></div>
                <span>{T.shieldsUp}</span>
            </div>
            <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-gray-400"></div>
                <span>{T.modeStandard}</span>
            </div>
            {(() => { const wcId = tabWcIds[activeTabId]; const n = wcId ? (tabBlockedStats[wcId]?.blocked ?? 0) : 0; return <span className={n > 0 ? 'text-green-500' : ''}>Blocked: {n}</span>; })()}
        </div>
        <span className="opacity-60">Created by Peter Obala · NovaOS Browser v1.0</span>
        <div className="flex gap-4 items-center">
            <button onClick={() => setIsHistoryOpen(true)} className="hover:opacity-100 opacity-50 transition-opacity">{T.history}</button>
            <button onClick={() => setIsCookiesOpen(true)} className="hover:opacity-100 opacity-50 transition-opacity">{T.cookies}</button>
            <button onClick={() => setIsDownloadsOpen(true)} className="hover:opacity-100 opacity-50 transition-opacity">{T.downloads}{downloads.filter(d => d.state === 'progressing').length > 0 ? ` (${downloads.filter(d => d.state === 'progressing').length})` : ''}</button>
        </div>
      </div>

      {/* Modals */}
      <HistoryModal
        isOpen={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        history={browsingHistory}
        onNavigate={navigateTo}
        onClear={() => setBrowsingHistory([])}
        isDarkMode={isDarkMode}
      />
      <DownloadManager
        isOpen={isDownloadsOpen}
        onClose={() => setIsDownloadsOpen(false)}
        downloads={downloads}
        onClear={() => setDownloads([])}
        isDarkMode={isDarkMode}
      />
      <CookiesModal
        isOpen={isCookiesOpen}
        onClose={() => setIsCookiesOpen(false)}
        currentUrl={activeTab?.url || ''}
        isDarkMode={isDarkMode}
        onClearAll={async () => { await (window as any).nova?.session?.clearCookies(); }}
        onClearCache={async () => { await (window as any).nova?.session?.clearCache(); }}
      />
    </div>
    </LanguageProvider>
  );
};

export default App;
