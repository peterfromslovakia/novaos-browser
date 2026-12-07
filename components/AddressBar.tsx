
import React, { useState, useEffect } from 'react';
import { ICONS } from '../constants';
import PrivacyPopover from './PrivacyPopover';
import { PrivacySettings, SiteSecurityStats } from '../types';
import { useT } from '../LanguageContext';

interface AddressBarProps {
  url: string;
  onNavigate: (url: string) => void;
  onHome: () => void;
  onSettings: () => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onHardReload: () => void;
  onReaderToggle: () => void;
  onBookmarkToggle: () => void;
  onAIToggle: () => void;
  onThemeToggle: () => void;
  onDevToolsToggle: () => void;
  onVaultToggle: () => void;
  onControlCenterToggle: () => void;
  onAISummarize: () => void;
  onTogglePrivacySetting: (key: keyof PrivacySettings) => void;
  privacySettings: PrivacySettings;
  securityStats: SiteSecurityStats;
  isReaderActive: boolean;
  isBookmarked: boolean;
  isAIActive: boolean;
  isDarkMode: boolean;
  isDevToolsActive: boolean;
  isLoading: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
  searchEngine?: string;
  pageBlockedCount?: number;
  pageBlockedList?: { domain: string; count: number; types: string[] }[];
}

const AddressBar: React.FC<AddressBarProps> = ({ 
  url, 
  onNavigate, 
  onHome, 
  onSettings,
  onBack,
  onForward,
  onReload,
  onHardReload,
  onReaderToggle,
  onBookmarkToggle,
  onAIToggle,
  onThemeToggle,
  onDevToolsToggle,
  onVaultToggle,
  onControlCenterToggle,
  onAISummarize,
  onTogglePrivacySetting,
  privacySettings,
  securityStats,
  isReaderActive,
  isBookmarked,
  isAIActive,
  isDarkMode,
  isDevToolsActive,
  isLoading,
  canGoBack = true,
  canGoForward = false,
  searchEngine = 'google',
  pageBlockedCount = 0,
  pageBlockedList = [],
}) => {
  const T = useT();
  const SEARCH_URLS: Record<string, string> = {
    google:     'https://www.google.com/search?q=',
    bing:       'https://www.bing.com/search?q=',
    duckduckgo: 'https://duckduckgo.com/?q=',
    ecosia:     'https://www.ecosia.org/search?q=',
    startpage:  'https://www.startpage.com/search?q=',
  };
  const [inputValue, setInputValue] = useState(url);
  const [isFocused, setIsFocused] = useState(false);
  const [showPrivacyPopover, setShowPrivacyPopover] = useState(false);

  useEffect(() => {
    setInputValue(url === 'nova://home' ? '' : url);
  }, [url]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    let target = inputValue.trim();
    if (!target) return;

    if (!target.includes('.') && !target.startsWith('http')) {
      const baseUrl = SEARCH_URLS[searchEngine] || SEARCH_URLS.google;
      onNavigate(`${baseUrl}${encodeURIComponent(target)}`);
    } else {
      if (!target.startsWith('http')) {
        target = 'https://' + target;
      }
      onNavigate(target);
    }
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  const isInternal = url === 'nova://home';
  const totalBlocked = securityStats.adsBlocked + securityStats.trackersBlocked;

  return (
    <div className="flex items-center gap-4 px-6 py-2 w-full max-w-6xl mx-auto h-14">
      {/* Left Navigation - Aligned with the center of the bar */}
      <div className="flex items-center gap-1 flex-shrink-0">
        <button onClick={onBack} disabled={!canGoBack} className="w-9 h-9 flex items-center justify-center hover:bg-black/5 rounded-full transition-colors opacity-70 hover:opacity-100 disabled:opacity-20" title="Späť">
          <ICONS.Back />
        </button>
        <button onClick={onForward} disabled={!canGoForward} className="w-9 h-9 flex items-center justify-center hover:bg-black/5 rounded-full transition-colors opacity-70 hover:opacity-100 disabled:opacity-20" title="Dopredu">
          <ICONS.Forward />
        </button>
        <button onClick={onHome} className={`w-9 h-9 flex items-center justify-center hover:bg-black/5 rounded-full transition-colors opacity-70 hover:opacity-100 ${url === 'nova://home' ? 'text-blue-600 opacity-100' : ''}`} title={T.home}>
          <ICONS.Home />
        </button>
        <button
          onClick={onReload}
          onContextMenu={(e) => { e.preventDefault(); onHardReload(); }}
          className="w-9 h-9 flex items-center justify-center hover:bg-black/5 rounded-full transition-colors opacity-70 hover:opacity-100"
          title={T.reload}
        >
          <ICONS.Refresh />
        </button>
      </div>

      {/* Center Address Input */}
      <div className="flex-1 relative flex items-center h-full">
        <form 
          onSubmit={handleSubmit}
          className={`flex-1 flex items-center h-10 px-4 rounded-2xl transition-all duration-300 relative group
            ${isFocused ? 'bg-white shadow-lg ring-2 ring-blue-500/15' : 'bg-black/5 hover:bg-black/10'}`}
        >
          <div className="mr-3 flex items-center relative">
            {isLoading ? (
              <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
            ) : (
              <button 
                type="button"
                onClick={() => setShowPrivacyPopover(!showPrivacyPopover)}
                className={`relative p-1 rounded-lg transition-all ${privacySettings.globalShieldsUp ? 'text-blue-600 bg-blue-50' : 'text-gray-400 opacity-50'}`}
              >
                <ICONS.Shield />
                {privacySettings.globalShieldsUp && totalBlocked > 0 && (
                  <span className="absolute -top-1 -right-1 bg-blue-600 text-white text-[7px] font-black px-1 rounded-full border border-white min-w-[14px] flex items-center justify-center">
                    {totalBlocked > 99 ? '99+' : totalBlocked}
                  </span>
                )}
              </button>
            )}
          </div>
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => setIsFocused(false)}
            placeholder={T.searchOrUrl}
            className={`bg-transparent border-none outline-none w-full text-sm font-semibold transition-colors 
              ${isDarkMode 
                ? 'text-white placeholder-gray-400' 
                : 'text-gray-950 placeholder-gray-600'}`}
          />
          <div className="absolute right-3 flex items-center gap-1">
            {!isInternal && (
              <button 
                type="button"
                onClick={(e) => { e.stopPropagation(); onAISummarize(); }}
                className="p-1.5 text-indigo-500 hover:bg-indigo-100 rounded-lg transition-all"
                title={T.aiSummarize}
              >
                <ICONS.Book />
              </button>
            )}
            {!isInternal && (
              <button 
                type="button"
                onClick={(e) => { e.stopPropagation(); onBookmarkToggle(); }}
                className={`p-1.5 rounded-lg transition-all ${isBookmarked ? 'text-blue-600 bg-blue-50' : 'text-gray-400 hover:bg-black/5'}`}
                title={T.bookmarkSave}
              >
                <ICONS.Bookmark filled={isBookmarked} size={16} />
              </button>
            )}
          </div>
        </form>
        
        <PrivacyPopover 
          isOpen={showPrivacyPopover}
          onClose={() => setShowPrivacyPopover(false)}
          settings={privacySettings}
          stats={securityStats}
          url={url}
          onToggleSetting={onTogglePrivacySetting}
          isDarkMode={isDarkMode}
        />
      </div>

      {/* Right Tools - Perfectly Aligned */}
      <div className="flex items-center gap-1 flex-shrink-0">
        <button onClick={onVaultToggle} className="w-10 h-10 flex items-center justify-center rounded-full transition-all duration-300 text-gray-600 hover:bg-gray-100" title="Nova Vault">
          <ICONS.Vault />
        </button>
        <button onClick={onAIToggle} className={`h-10 px-3 rounded-full transition-all duration-300 flex items-center gap-2 ${isAIActive ? 'bg-indigo-600 text-white shadow-md' : 'hover:bg-indigo-50 text-indigo-600 font-bold text-xs'}`} title="Nova AI">
          <ICONS.Sparkles />
          {isAIActive && <span className="text-[10px] font-black uppercase">Active</span>}
        </button>
        <button onClick={onControlCenterToggle} className="w-10 h-10 flex items-center justify-center rounded-full transition-all duration-300 hover:bg-gray-100 text-gray-600" title="Control Center">
          <ICONS.Sliders />
        </button>

        <button onClick={onThemeToggle} className="w-10 h-10 flex items-center justify-center hover:bg-black/5 rounded-full transition-colors opacity-70 hover:opacity-100" title="Prepnúť tému">
          {isDarkMode ? <ICONS.Sun /> : <ICONS.Moon />}
        </button>
        <button onClick={onSettings} className="w-10 h-10 flex items-center justify-center hover:bg-black/5 rounded-full transition-colors opacity-70 hover:opacity-100" title={T.settings}>
          <ICONS.Settings />
        </button>
      </div>
    </div>
  );
};

export default AddressBar;
