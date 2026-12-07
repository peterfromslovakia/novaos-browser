import React, { useState, useMemo } from 'react';
import { ICONS } from '../constants';
import { useT } from '../LanguageContext';

export interface HistoryEntry {
  id: string;
  url: string;
  title: string;
  favicon?: string;
  visitedAt: number;
}

interface HistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  history: HistoryEntry[];
  onNavigate: (url: string) => void;
  onClear: () => void;
  isDarkMode: boolean;
}

const HistoryModal: React.FC<HistoryModalProps> = ({ isOpen, onClose, history, onNavigate, onClear, isDarkMode }) => {
  const T = useT();
  const [search, setSearch] = useState('');

  const grouped = useMemo(() => {
    const q = search.toLowerCase();
    const filtered = q
      ? history.filter(e => e.url.toLowerCase().includes(q) || e.title.toLowerCase().includes(q))
      : history;

    const groups: Record<string, HistoryEntry[]> = {};
    for (const entry of filtered) {
      const d = new Date(entry.visitedAt);
      const today = new Date();
      let label = '';
      if (d.toDateString() === today.toDateString()) label = T.today;
      else if (d.toDateString() === new Date(today.getTime() - 86400000).toDateString()) label = T.yesterday;
      else label = d.toLocaleDateString('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' });
      groups[label] = groups[label] || [];
      groups[label].push(entry);
    }
    return groups;
  }, [history, search]);

  if (!isOpen) return null;

  const glass = isDarkMode ? 'dark-glass' : 'glass';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/30 backdrop-blur-md">
      <div className={`${glass} w-full max-w-2xl rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col h-[600px] border border-white/50`}>
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-black/5 bg-white/10">
          <div className="flex items-center gap-3">
            <ICONS.Book />
            <h2 className="text-xl font-bold">{T.historyTitle}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClear}
              className="text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-xl text-red-500 hover:bg-red-500/10 transition-all"
            >
              Vymazať
            </button>
            <button onClick={onClose} className="p-2 hover:bg-black/5 rounded-full"><ICONS.Close /></button>
          </div>
        </div>

        {/* Search */}
        <div className="px-6 py-3 border-b border-black/5">
          <div className={`flex items-center gap-2 px-3 py-2 rounded-2xl ${isDarkMode ? 'bg-white/10' : 'bg-black/5'}`}>
            <ICONS.Search />
            <input
              autoFocus
              type="text"
              placeholder={T.searchHistory}
              className="flex-1 bg-transparent outline-none text-sm"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {Object.keys(grouped).length === 0 && (
            <div className="h-full flex flex-col items-center justify-center opacity-30 gap-4">
              <ICONS.Book />
              <p className="font-bold uppercase tracking-widest text-xs">{T.noHistory}</p>
            </div>
          )}
          {Object.entries(grouped).map(([date, entries]) => (
            <div key={date}>
              <p className="text-[9px] font-black uppercase tracking-[0.2em] opacity-50 mb-2 px-2">{date}</p>
              <div className="space-y-1">
                {entries.map(entry => (
                  <button
                    key={entry.id}
                    onClick={() => { onNavigate(entry.url); onClose(); }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-all text-left ${isDarkMode ? 'hover:bg-white/10' : 'hover:bg-black/5'}`}
                  >
                    {entry.favicon
                      ? <img src={entry.favicon} className="w-4 h-4 rounded-sm flex-shrink-0" onError={e => { (e.target as HTMLImageElement).style.display = 'none'; }} />
                      : <div className={`w-4 h-4 rounded-sm flex-shrink-0 ${isDarkMode ? 'bg-gray-600' : 'bg-gray-200'}`} />
                    }
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold truncate">{entry.title || entry.url}</div>
                      <div className="text-[10px] opacity-40 truncate">{entry.url}</div>
                    </div>
                    <span className="text-[9px] opacity-30 flex-shrink-0">
                      {new Date(entry.visitedAt).toLocaleTimeString('sk-SK', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default HistoryModal;
