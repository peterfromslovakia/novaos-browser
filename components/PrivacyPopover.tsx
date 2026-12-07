
import React from 'react';
import { ICONS } from '../constants';
import { PrivacySettings, SiteSecurityStats } from '../types';
import { useT } from '../LanguageContext';

interface PrivacyPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  settings: PrivacySettings;
  stats: SiteSecurityStats;
  url: string;
  onToggleSetting: (key: keyof PrivacySettings) => void;
  isDarkMode: boolean;
}

const PrivacyPopover: React.FC<PrivacyPopoverProps> = ({
  isOpen, onClose, settings, stats, url, onToggleSetting, isDarkMode
}) => {
  const T = useT();
  if (!isOpen) return null;

  const glassClass = isDarkMode ? 'dark-glass' : 'glass';
  const siteHostname = url.replace('https://', '').replace('http://', '').split('/')[0];

  return (
    <div className="absolute top-12 left-0 z-[200] w-80 animate-in fade-in zoom-in-95 duration-200">
      <div className={`${glassClass} rounded-[2.5rem] shadow-2xl p-6 border border-white/50 flex flex-col gap-5`}>
        <div className="flex justify-between items-center">
            <div className="flex items-center gap-2">
                <ICONS.Shield className={settings.globalShieldsUp ? "text-blue-500" : "text-gray-400"} />
                <h3 className="text-xs font-black uppercase tracking-widest">Nova Shield</h3>
            </div>
            <button onClick={onClose} className="p-1 hover:bg-black/5 rounded-full"><ICONS.Close /></button>
        </div>

        <div className={`p-4 rounded-3xl flex items-center justify-between transition-colors ${settings.globalShieldsUp ? 'bg-blue-600 text-white' : 'bg-black/5 text-gray-400'}`}>
            <div className="flex flex-col">
                <span className="text-[10px] font-black uppercase tracking-tight">Ochrana pre web</span>
                <span className="text-xs font-bold truncate max-w-[140px]">{siteHostname}</span>
            </div>
            <button 
                onClick={() => onToggleSetting('globalShieldsUp')}
                className={`w-12 h-6 rounded-full relative transition-all ${settings.globalShieldsUp ? 'bg-white/30' : 'bg-gray-300'}`}
            >
                <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${settings.globalShieldsUp ? 'right-1' : 'left-1'}`}></div>
            </button>
        </div>

        <div className="space-y-3">
            <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="opacity-60">Zablokované reklamy</span>
                <span className="bg-blue-500/10 text-blue-600 px-2 py-0.5 rounded-full">{stats.adsBlocked}</span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="opacity-60">Detegované trackery</span>
                <span className="bg-purple-500/10 text-purple-600 px-2 py-0.5 rounded-full">{stats.trackersBlocked}</span>
            </div>
            <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="opacity-60">Cookies tretích strán</span>
                <span className="bg-orange-500/10 text-orange-600 px-2 py-0.5 rounded-full">{stats.cookiesBlocked}</span>
            </div>
        </div>

        <div className="border-t border-black/5 pt-4 space-y-3">
            {[
                { label: T.rowBlockAds, key: 'adBlockEnabled' as keyof PrivacySettings },
                { label: T.rowBlockTrackers, key: 'trackerBlockEnabled' as keyof PrivacySettings },
                { label: T.rowBlockCookies, key: 'cookieBlockEnabled' as keyof PrivacySettings },
            ].map((item) => (
                <div key={item.key} className="flex items-center justify-between">
                    <span className="text-[10px] font-bold opacity-70">{item.label}</span>
                    <button 
                        disabled={!settings.globalShieldsUp}
                        onClick={() => onToggleSetting(item.key)}
                        className={`w-8 h-4 rounded-full relative transition-all ${!settings.globalShieldsUp ? 'bg-gray-200' : settings[item.key] ? 'bg-green-500' : 'bg-gray-300'}`}
                    >
                        <div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all ${settings[item.key] ? 'right-0.5' : 'left-0.5'}`}></div>
                    </button>
                </div>
            ))}
        </div>

        <div className="bg-black/5 p-3 rounded-2xl">
            <p className="text-[9px] font-bold opacity-40 uppercase mb-2">Aktívny zoznam blokovania</p>
            <div className="flex flex-wrap gap-1">
                {stats.blockedList.map((domain, i) => (
                    <span key={i} className="text-[8px] bg-white/50 px-2 py-1 rounded-md border border-black/5">{domain}</span>
                ))}
            </div>
        </div>
      </div>
    </div>
  );
};

export default PrivacyPopover;
