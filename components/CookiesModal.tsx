import React, { useEffect, useState } from 'react';
import { ICONS } from '../constants';
import { useT } from '../LanguageContext';

interface Cookie {
  name: string;
  domain: string;
  path: string;
  secure?: boolean;
  httpOnly?: boolean;
  session?: boolean;
  expirationDate?: number;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  currentUrl: string;
  isDarkMode: boolean;
  onClearAll: () => void;
  onClearCache: () => void;
}

const CookiesModal: React.FC<Props> = ({ isOpen, onClose, currentUrl, isDarkMode, onClearAll, onClearCache }) => {
  const T = useT();
  const [cookies, setCookies] = useState<Cookie[]>([]);
  const [loading, setLoading] = useState(false);
  const [cleared, setCleared] = useState(false);
  const [tab, setTab] = useState<'page' | 'all'>('page');

  useEffect(() => {
    if (!isOpen) return;
    setCleared(false);
    loadCookies();
  }, [isOpen, currentUrl, tab]);

  const loadCookies = async () => {
    if (!(window as any).nova?.session) return;
    setLoading(true);
    try {
      const url = tab === 'page' ? currentUrl : undefined;
      const data = await (window as any).nova.session.getCookies(url);
      setCookies(data || []);
    } catch {}
    setLoading(false);
  };

  const handleClearAll = async () => {
    await onClearAll();
    setCleared(true);
    setCookies([]);
  };

  if (!isOpen) return null;

  const bg = isDarkMode ? 'bg-gray-900 text-gray-100' : 'bg-white text-gray-800';
  const rowBg = isDarkMode ? 'border-gray-800 hover:bg-gray-800' : 'border-gray-50 hover:bg-gray-50';

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className={`${bg} rounded-3xl shadow-2xl w-[640px] max-h-[80vh] flex flex-col overflow-hidden`}>
        {/* Header */}
        <div className={`flex items-center justify-between px-6 py-4 border-b ${isDarkMode ? 'border-gray-800' : 'border-gray-100'}`}>
          <h2 className="font-bold text-base">Cookies & Cache</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-black/5 rounded-full"><ICONS.Close /></button>
        </div>

        {/* Tabs */}
        <div className={`flex px-6 pt-3 gap-2 border-b ${isDarkMode ? 'border-gray-800' : 'border-gray-100'}`}>
          {(['page', 'all'] as const).map(t => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`pb-2 px-3 text-sm font-semibold border-b-2 transition-all ${tab === t ? 'border-blue-500 text-blue-500' : 'border-transparent opacity-50'}`}
            >
              {t === 'page' ? T.cookiesThisPage : T.cookiesAll}
            </button>
          ))}
        </div>

        {/* Cookie list */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-8 text-center opacity-40 text-sm">Načítavam...</div>
          ) : cleared ? (
            <div className="p-8 text-center opacity-40 text-sm">✓ Cookies vymazané</div>
          ) : cookies.length === 0 ? (
            <div className="p-8 text-center opacity-40 text-sm">Žiadne cookies</div>
          ) : (
            <table className="w-full text-xs">
              <thead className={`sticky top-0 ${isDarkMode ? 'bg-gray-900' : 'bg-white'}`}>
                <tr className="text-left opacity-40 font-bold uppercase text-[10px]">
                  <th className="px-4 py-2">Názov</th>
                  <th className="px-4 py-2">Doména</th>
                  <th className="px-4 py-2">Flags</th>
                  <th className="px-4 py-2">Platnosť</th>
                </tr>
              </thead>
              <tbody>
                {cookies.map((c, i) => (
                  <tr key={i} className={`border-t ${rowBg}`}>
                    <td className="px-4 py-1.5 font-mono font-medium max-w-[160px] truncate">{c.name}</td>
                    <td className="px-4 py-1.5 opacity-70 truncate max-w-[140px]">{c.domain}</td>
                    <td className="px-4 py-1.5">
                      <div className="flex gap-1 flex-wrap">
                        {c.secure && <span className="px-1 bg-green-100 text-green-700 rounded text-[9px]">S</span>}
                        {c.httpOnly && <span className="px-1 bg-blue-100 text-blue-700 rounded text-[9px]">H</span>}
                        {c.session && <span className="px-1 bg-orange-100 text-orange-700 rounded text-[9px]">SES</span>}
                      </div>
                    </td>
                    <td className="px-4 py-1.5 opacity-50">
                      {c.expirationDate ? new Date(c.expirationDate * 1000).toLocaleDateString('sk') : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer actions */}
        <div className={`flex items-center justify-between px-6 py-4 border-t ${isDarkMode ? 'border-gray-800' : 'border-gray-100'}`}>
          <div className="text-xs opacity-40">{cookies.length} cookie{cookies.length !== 1 ? 's' : ''}</div>
          <div className="flex gap-2">
            <button
              onClick={onClearCache}
              className="px-3 py-1.5 text-xs rounded-xl border border-gray-300 hover:border-orange-400 hover:text-orange-600 transition-all"
            >
              Vymazať cache
            </button>
            <button
              onClick={handleClearAll}
              className="px-3 py-1.5 text-xs rounded-xl bg-red-500 text-white hover:bg-red-600 transition-all"
            >
              Vymazať cookies & storage
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CookiesModal;
