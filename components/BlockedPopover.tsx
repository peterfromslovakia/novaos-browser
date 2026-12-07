import React, { useEffect, useRef } from 'react';

interface BlockedEntry {
  domain: string;
  count: number;
  types: string[];
}

interface Props {
  blockedCount: number;
  blockedList: BlockedEntry[];
  onClose: () => void;
  isDarkMode: boolean;
}

const TYPE_LABEL: Record<string, string> = {
  script: 'JS',
  image: 'IMG',
  stylesheet: 'CSS',
  media: 'MED',
  xhr: 'XHR',
  fetch: 'XHR',
  sub_frame: 'FRM',
  other: '?',
};

function typeLabel(types: string[]) {
  const labels = [...new Set(types.map(t => TYPE_LABEL[t] || '?'))];
  return labels.slice(0, 3).join(' · ');
}

const BlockedPopover: React.FC<Props> = ({ blockedCount, blockedList, onClose, isDarkMode }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  const bg = isDarkMode ? 'bg-gray-900 border-gray-700 text-gray-100' : 'bg-white border-gray-200 text-gray-800';

  return (
    <div ref={ref} className={`absolute right-0 top-12 w-72 rounded-2xl border shadow-2xl z-50 overflow-hidden ${bg}`}>
      {/* Header */}
      <div className={`px-4 py-3 border-b flex items-center justify-between ${isDarkMode ? 'border-gray-700 bg-gray-800' : 'border-gray-100 bg-gray-50'}`}>
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
          <span className="font-semibold text-sm">Zablokované na tejto stránke</span>
        </div>
        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${isDarkMode ? 'bg-indigo-700 text-white' : 'bg-indigo-100 text-indigo-700'}`}>
          {blockedCount}
        </span>
      </div>

      {/* List */}
      <div className="max-h-72 overflow-y-auto">
        {blockedList.length === 0 ? (
          <div className={`px-4 py-6 text-center text-sm ${isDarkMode ? 'text-gray-400' : 'text-gray-400'}`}>
            Nič nezablokované
          </div>
        ) : (
          blockedList.map(({ domain, count, types }) => (
            <div key={domain} className={`flex items-center justify-between px-4 py-2 text-xs border-b last:border-0 ${isDarkMode ? 'border-gray-800 hover:bg-gray-800' : 'border-gray-50 hover:bg-gray-50'}`}>
              <div className="flex flex-col min-w-0">
                <span className="font-medium truncate">{domain}</span>
                <span className={`text-[10px] ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>{typeLabel(types)}</span>
              </div>
              <span className={`ml-2 shrink-0 font-bold px-1.5 py-0.5 rounded ${isDarkMode ? 'bg-red-900 text-red-300' : 'bg-red-50 text-red-600'}`}>
                {count}×
              </span>
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      <div className={`px-4 py-2 text-[10px] ${isDarkMode ? 'text-gray-500 border-gray-700' : 'text-gray-400 border-gray-100'} border-t`}>
        Powered by EasyList · EasyPrivacy · uBlock
      </div>
    </div>
  );
};

export default BlockedPopover;
