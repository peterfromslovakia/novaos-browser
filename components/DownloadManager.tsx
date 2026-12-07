import React from 'react';
import { ICONS } from '../constants';
import { useT } from '../LanguageContext';

export interface Download {
  id: string;
  url: string;
  filename: string;
  received: number;
  total: number;
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted';
  path?: string;
  startedAt: number;
}

interface DownloadManagerProps {
  downloads: Download[];
  onClear: () => void;
  isDarkMode: boolean;
  isOpen: boolean;
  onClose: () => void;
}

function formatBytes(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

const DownloadManager: React.FC<DownloadManagerProps> = ({ downloads, onClear, isDarkMode, isOpen, onClose }) => {
  const T = useT();
  if (!isOpen) return null;
  const glass = isDarkMode ? 'dark-glass' : 'glass';

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/30 backdrop-blur-md">
      <div className={`${glass} w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col h-[480px] border border-white/50`}>
        <div className="flex items-center justify-between p-6 border-b border-black/5 bg-white/10">
          <div className="flex items-center gap-3">
            <ICONS.Folder />
            <h2 className="text-xl font-bold">{T.downloadsTitle}</h2>
          </div>
          <div className="flex items-center gap-2">
            {downloads.length > 0 && (
              <button onClick={onClear} className="text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-xl text-red-500 hover:bg-red-500/10 transition-all">
                Vymazať
              </button>
            )}
            <button onClick={onClose} className="p-2 hover:bg-black/5 rounded-full"><ICONS.Close /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {downloads.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center opacity-30 gap-4">
              <ICONS.Folder />
              <p className="font-bold uppercase tracking-widest text-xs">Žiadne stiahnutia</p>
            </div>
          )}
          {[...downloads].reverse().map(dl => {
            const pct = dl.total > 0 ? Math.round((dl.received / dl.total) * 100) : 0;
            const done = dl.state === 'completed';
            const failed = dl.state === 'cancelled' || dl.state === 'interrupted';
            return (
              <div key={dl.id} className={`p-4 rounded-2xl border ${isDarkMode ? 'border-white/10 bg-white/5' : 'border-black/5 bg-white/60'}`}>
                <div className="flex items-center gap-3 mb-2">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${done ? 'bg-green-500/20 text-green-600' : failed ? 'bg-red-500/20 text-red-500' : 'bg-blue-500/20 text-blue-600'}`}>
                    <ICONS.Folder />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold truncate">{dl.filename}</div>
                    <div className="text-[10px] opacity-50 truncate">{dl.url}</div>
                  </div>
                  <span className={`text-[10px] font-black uppercase ${done ? 'text-green-500' : failed ? 'text-red-500' : 'text-blue-500'}`}>
                    {done ? T.ok : failed ? T.error : `${pct}%`}
                  </span>
                </div>
                {!done && !failed && (
                  <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDarkMode ? 'bg-white/10' : 'bg-black/10'}`}>
                    <div className="h-full bg-blue-500 transition-all duration-300 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                )}
                <div className="text-[9px] opacity-40 mt-1">
                  {done
                    ? `${formatBytes(dl.total)} · ${dl.path}`
                    : `${formatBytes(dl.received)} / ${dl.total > 0 ? formatBytes(dl.total) : '?'}`
                  }
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default DownloadManager;
