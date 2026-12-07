
import React from 'react';
import { ICONS } from '../constants';
import { PrivacySettings } from '../types';

interface BlockedEntry {
  domain: string;
  count: number;
  types: string[];
}

interface ControlCenterProps {
  isOpen: boolean;
  onClose: () => void;
  isDarkMode: boolean;
  isFocusMode: boolean;
  onToggleFocus: () => void;
  isEcoMode: boolean;
  onToggleEco: () => void;
  privacySettings: PrivacySettings;
  onTogglePrivacy: (key: keyof PrivacySettings) => void;
  blockingEnabled: boolean;
  onToggleBlocking: () => void;
  pageBlockedCount?: number;
  pageBlockedList?: BlockedEntry[];
  onAllowDomain?: (domain: string) => void;
  allowedDomains?: Set<string>;
}

const ControlCenter: React.FC<ControlCenterProps> = ({
  isOpen, onClose, isDarkMode, isFocusMode, onToggleFocus, isEcoMode, onToggleEco,
  privacySettings, onTogglePrivacy, blockingEnabled, onToggleBlocking,
  pageBlockedCount = 0, pageBlockedList = [], onAllowDomain, allowedDomains = new Set()
}) => {
  if (!isOpen) return null;

  const glassClass = isDarkMode ? 'dark-glass' : 'glass';

  return (
    <div className="w-full h-full overflow-y-auto">
      <div className={`${glassClass} rounded-[2.5rem] shadow-2xl p-6 border border-white/50 flex flex-col gap-6`}>
        <div className="flex justify-between items-center mb-2">
            <h3 className="text-sm font-black uppercase tracking-widest opacity-40">System Control</h3>
            <button onClick={onClose} className="p-1.5 hover:bg-black/5 rounded-full"><ICONS.Close /></button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button 
            onClick={onToggleFocus}
            className={`p-4 rounded-3xl flex flex-col gap-2 transition-all ${isFocusMode ? 'bg-indigo-600 text-white shadow-lg' : 'bg-black/5 hover:bg-black/10'}`}
          >
            <div className={`w-8 h-8 rounded-full flex items-center justify-center ${isFocusMode ? 'bg-white/20' : 'bg-indigo-100 text-indigo-600'}`}>
              <ICONS.Moon />
            </div>
            <span className="text-[10px] font-bold">Focus Mode</span>
          </button>

          <button 
            onClick={onToggleEco}
            className={`p-4 rounded-3xl flex flex-col gap-2 transition-all ${isEcoMode ? 'bg-green-600 text-white shadow-lg' : 'bg-black/5 hover:bg-black/10'}`}
          >
            <div className={`w-8 h-8 rounded-full flex items-center justify-center ${isEcoMode ? 'bg-white/20' : 'bg-green-100 text-green-600'}`}>
              <ICONS.Wifi />
            </div>
            <span className="text-[10px] font-bold">Eco Mode</span>
          </button>
        </div>

        <div className="space-y-4">
           <div className="flex flex-col gap-2">
              <div className="flex justify-between text-[10px] font-bold opacity-50">
                 <span>BRIGHTNESS</span>
                 <span>85%</span>
              </div>
              <div className="h-4 bg-black/5 rounded-full overflow-hidden p-1">
                 <div className="h-full bg-orange-400 rounded-full" style={{ width: '85%' }}></div>
              </div>
           </div>
        </div>

        {/* Ad blocking master toggle — funkčný cez privacy:setEnabled IPC */}
        <div className={`p-4 rounded-3xl flex items-center justify-between ${isDarkMode ? 'bg-white/5' : 'bg-black/5'}`}>
          <div className="flex items-center gap-3">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${blockingEnabled ? 'bg-green-500 text-white' : 'bg-gray-300 text-gray-500'}`}>
              <ICONS.Shield />
            </div>
            <div className="flex flex-col">
              <span className="text-[11px] font-black uppercase">Blokovanie reklám</span>
              <span className="text-[9px] opacity-40">{blockingEnabled ? 'Aktívne' : 'Vypnuté'}</span>
            </div>
          </div>
          <button
            onClick={onToggleBlocking}
            className={`w-10 h-5 rounded-full relative transition-all ${blockingEnabled ? 'bg-green-500' : 'bg-gray-300'}`}
          >
            <div className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${blockingEnabled ? 'right-0.5' : 'left-0.5'}`}></div>
          </button>
        </div>

        {/* Zablokované na stránke — s možnosťou povoliť jednotlivé domény */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase opacity-40">Zablokované na stránke</span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${pageBlockedCount > 0 ? 'bg-green-100 text-green-700' : 'bg-black/5 opacity-40'}`}>
              {pageBlockedCount}
            </span>
          </div>
          <div className={`rounded-2xl overflow-hidden ${isDarkMode ? 'bg-white/5' : 'bg-black/5'}`}>
            {pageBlockedList.length === 0 ? (
              <div className="px-4 py-4 text-[11px] opacity-40 text-center">Nič nezablokované</div>
            ) : (
              <div className="max-h-52 overflow-y-auto">
                {pageBlockedList.map(({ domain, count, types }) => {
                  const allowed = allowedDomains.has(domain);
                  return (
                    <div key={domain} className={`flex items-center justify-between px-3 py-2 text-[11px] border-b last:border-0 ${isDarkMode ? 'border-white/5' : 'border-black/5'} ${allowed ? 'opacity-40' : ''}`}>
                      <div className="flex flex-col min-w-0">
                        <span className="font-medium truncate">{domain}</span>
                        <span className="text-[9px] opacity-40">{[...new Set(types)].join(' · ')}</span>
                      </div>
                      <div className="flex items-center gap-1.5 ml-2 shrink-0">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${isDarkMode ? 'bg-red-900/50 text-red-300' : 'bg-red-50 text-red-600'}`}>{count}×</span>
                        <button
                          onClick={() => onAllowDomain?.(domain)}
                          className={`text-[9px] px-2 py-0.5 rounded-full border transition-all ${allowed ? 'border-green-400 text-green-600 bg-green-50' : 'border-gray-300 text-gray-400 hover:border-green-500 hover:text-green-600'}`}
                        >
                          {allowed ? '✓ OK' : 'Povoliť'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <span className="text-[9px] opacity-30 text-center">EasyList · EasyPrivacy · uBlock</span>
        </div>

      </div>
    </div>
  );
};

export default ControlCenter;
