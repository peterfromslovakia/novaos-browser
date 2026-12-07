
import React, { useState, useEffect, useRef } from 'react';
import { ICONS } from '../constants';
import { Tab } from '../types';

interface DevToolsProps {
  activeTab: Tab;
  onClose: () => void;
  isDarkMode: boolean;
}

const DevTools: React.FC<DevToolsProps> = ({ activeTab, onClose, isDarkMode }) => {
  const [activePane, setActivePane] = useState<'console' | 'elements' | 'network'>('console');
  const [logs, setLogs] = useState<{ type: 'log' | 'error' | 'warn', text: string, time: string }[]>([]);
  const [consoleInput, setConsoleInput] = useState('');
  const [inspectedSelector, setInspectedSelector] = useState<string | null>(null);
  
  const logScrollRef = useRef<HTMLDivElement>(null);
  const elementsContainerRef = useRef<HTMLDivElement>(null);
  const tagRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    setLogs([
      { type: 'log', text: `NovaOS Engine Initialized [v1.0.25]`, time: new Date().toLocaleTimeString() },
      { type: 'log', text: `Attaching to viewport: ${activeTab.url}`, time: new Date().toLocaleTimeString() },
      { type: 'log', text: `Secure sandbox established.`, time: new Date().toLocaleTimeString() },
    ]);
  }, [activeTab.url]);

  useEffect(() => {
    if (logScrollRef.current) {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [logs]);

  useEffect(() => {
    if (activePane === 'elements' && inspectedSelector && tagRefs.current[inspectedSelector]) {
      tagRefs.current[inspectedSelector]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activePane, inspectedSelector]);

  const handleConsoleExecute = (e: React.FormEvent) => {
    e.preventDefault();
    const input = consoleInput.trim();
    if (!input) return;

    const newLog = { type: 'log' as const, text: `> ${input}`, time: new Date().toLocaleTimeString() };
    let responseText = '';

    const lowerInput = input.toLowerCase();

    // Custom 'inspect' command logic
    if (lowerInput.startsWith('inspect ')) {
      const selector = input.slice(8).trim();
      const validSelectors = ['html', 'head', 'body', 'viewport', 'iframe'];
      
      if (validSelectors.includes(selector.toLowerCase())) {
        setInspectedSelector(selector.toLowerCase());
        setActivePane('elements');
        responseText = `Inspecting ${selector}...`;
      } else {
        setLogs(prev => [...prev, newLog, { type: 'warn', text: `Selector '${selector}' not found in virtual DOM. Try: body, html, iframe.`, time: new Date().toLocaleTimeString() }]);
        setConsoleInput('');
        return;
      }
    } else {
      try {
        if (lowerInput === 'help') {
          responseText = 'Available commands: help, clear, info, status, inspect <selector>';
        } else if (lowerInput === 'clear') {
          setLogs([]);
          setConsoleInput('');
          return;
        } else if (lowerInput === 'status') {
          responseText = `Tab: ${activeTab.title}\nURL: ${activeTab.url}\nLoading: ${activeTab.isLoading}`;
        } else {
          // eval is only available in local dev mode (localhost) — disabled in production
          if (window.location.hostname !== 'localhost') {
            responseText = '[Konzola je dostupná iba v lokálnom vývojovom režime]';
          } else {
            // eslint-disable-next-line no-eval
            const result = eval(input);
            responseText = String(result);
          }
        }
      } catch (err) {
        setLogs(prev => [...prev, newLog, { type: 'error', text: `Uncaught Error: ${err}`, time: new Date().toLocaleTimeString() }]);
        setConsoleInput('');
        return;
      }
    }

    setLogs(prev => [...prev, newLog, { type: 'log', text: responseText || 'undefined', time: new Date().toLocaleTimeString() }]);
    setConsoleInput('');
  };

  const glassClass = isDarkMode ? 'bg-[#1c1c1e] text-[#f2f2f7]' : 'bg-white text-gray-800';

  const renderSimulatedTag = (tag: string, content: string, depth: number = 0, isSelfClosing: boolean = false) => {
    const isHighlighted = inspectedSelector === tag.toLowerCase();
    return (
      <div 
        ref={el => { tagRefs.current[tag.toLowerCase()] = el; }}
        className={`pl-${depth * 4} py-0.5 transition-all duration-500 rounded px-2 ${isHighlighted ? 'bg-blue-500/20 ring-1 ring-blue-500 text-blue-400' : 'text-purple-500'}`}
      >
        <span>&lt;{tag}&gt;</span>
        {!isSelfClosing && (
          <>
            <span className="text-gray-400 mx-1">{content}</span>
            <span>&lt;/{tag}&gt;</span>
          </>
        )}
      </div>
    );
  };

  return (
    <div className={`flex flex-col h-full w-full rounded-t-[2rem] overflow-hidden border-t border-white/20 shadow-2xl transition-all duration-500 ${glassClass} backdrop-blur-3xl`}>
      {/* Header Tabs */}
      <div className={`flex items-center justify-between px-6 py-2 border-b ${isDarkMode ? 'border-white/10' : 'border-black/5'}`}>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2 mr-4">
             <div className="w-3 h-3 rounded-full bg-orange-500 shadow-sm"></div>
             <span className="text-[10px] font-black uppercase tracking-widest opacity-60">Nova Inspector</span>
          </div>
          <button 
            onClick={() => setActivePane('elements')}
            className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-all ${activePane === 'elements' ? 'bg-blue-600 text-white' : 'hover:bg-black/5 opacity-60'}`}
          >
            Elements
          </button>
          <button 
            onClick={() => setActivePane('console')}
            className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-all ${activePane === 'console' ? 'bg-blue-600 text-white' : 'hover:bg-black/5 opacity-60'}`}
          >
            Console
          </button>
          <button 
            onClick={() => setActivePane('network')}
            className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-all ${activePane === 'network' ? 'bg-blue-600 text-white' : 'hover:bg-black/5 opacity-60'}`}
          >
            Network
          </button>
        </div>
        <button onClick={onClose} className="p-2 hover:bg-black/5 rounded-full">
          <ICONS.Close />
        </button>
      </div>

      {/* Pane Content */}
      <div className="flex-1 overflow-hidden flex flex-col font-mono text-[11px]">
        {activePane === 'console' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div ref={logScrollRef} className="flex-1 overflow-y-auto p-4 space-y-1">
              {logs.map((log, i) => (
                <div key={i} className={`flex gap-3 py-0.5 border-b ${isDarkMode ? 'border-white/5' : 'border-black/5'} opacity-0 animate-in fade-in duration-300 fill-mode-forwards`}>
                  <span className="opacity-30 whitespace-nowrap">[{log.time}]</span>
                  <span className={`flex-1 break-all ${log.type === 'error' ? 'text-red-500' : log.type === 'warn' ? 'text-yellow-500' : ''}`}>
                    {log.text}
                  </span>
                </div>
              ))}
            </div>
            <form onSubmit={handleConsoleExecute} className={`p-3 border-t flex items-center gap-3 ${isDarkMode ? 'border-white/10 bg-black/20' : 'border-black/5 bg-gray-50'}`}>
              <span className="text-blue-500 font-bold">&gt;</span>
              <input 
                type="text"
                value={consoleInput}
                onChange={(e) => setConsoleInput(e.target.value)}
                placeholder="Execute JS or 'inspect <selector>'..."
                className="flex-1 bg-transparent outline-none border-none text-[12px]"
              />
            </form>
          </div>
        )}

        {activePane === 'elements' && (
          <div ref={elementsContainerRef} className="flex-1 overflow-y-auto p-6 space-y-6 scroll-smooth">
             <div className="p-4 rounded-2xl border border-blue-500/20 bg-blue-500/5">
                <p className="text-blue-500 mb-4 font-black uppercase tracking-widest text-[9px]">Virtual Document Root</p>
                <div className="space-y-2">
                   {renderSimulatedTag('html', 'lang="en"', 0)}
                   {renderSimulatedTag('head', '...', 4)}
                   {renderSimulatedTag('body', '', 4)}
                   <div className="pl-8 space-y-2">
                     {renderSimulatedTag('viewport', 'id="nova-viewport-isolation"', 0)}
                     <div className="pl-4">
                        <div className="text-gray-400 italic mb-1">// Web content frame: {activeTab.url}</div>
                        {renderSimulatedTag('iframe', `src="${activeTab.url}"`, 0, true)}
                     </div>
                   </div>
                   <div className="pl-4 text-purple-500">&lt;/body&gt;</div>
                   <div className="text-purple-500">&lt;/html&gt;</div>
                </div>
             </div>
             
             <div className="p-4 rounded-2xl border border-gray-500/20 bg-gray-500/5">
                <p className="text-gray-500 mb-3 font-black uppercase tracking-widest text-[9px]">Active Element Properties</p>
                <div className="grid grid-cols-2 gap-y-2 opacity-70">
                   <span className="font-bold">inspectedSelector:</span> 
                   <span className="text-blue-500">{inspectedSelector || 'none'}</span>
                   
                   <span>tabId:</span> 
                   <span className="text-orange-500">{activeTab.id}</span>
                   
                   <span>title:</span> 
                   <span className="text-green-500 truncate">"{activeTab.title}"</span>
                   
                   <span>readyState:</span> 
                   <span className="text-blue-500 font-bold">complete</span>
                   
                   <span>sandbox:</span> 
                   <span className="text-purple-500">enabled</span>
                </div>
             </div>
          </div>
        )}

        {activePane === 'network' && (
          <div className="flex-1 p-4">
             <div className="flex flex-col gap-1">
                <div className={`grid grid-cols-4 font-bold pb-2 border-b ${isDarkMode ? 'border-white/10' : 'border-black/5'} opacity-40 uppercase text-[9px]`}>
                   <span>Name</span>
                   <span>Status</span>
                   <span>Type</span>
                   <span>Time</span>
                </div>
                {[
                  { name: activeTab.url.split('/').pop() || 'index.html', status: 200, type: 'document', time: '12ms' },
                  { name: 'styles.css', status: 200, type: 'stylesheet', time: '5ms' },
                  { name: 'main.js', status: 200, type: 'script', time: '24ms' },
                  { name: 'api/gemini', status: 200, type: 'xhr', time: '142ms' },
                ].map((item, i) => (
                  <div key={i} className="grid grid-cols-4 py-2 border-b border-black/5 opacity-80 hover:bg-black/5 transition-colors cursor-default">
                    <span className="truncate">{item.name}</span>
                    <span className="text-green-500">{item.status} OK</span>
                    <span>{item.type}</span>
                    <span>{item.time}</span>
                  </div>
                ))}
             </div>
          </div>
        )}
      </div>

      {/* Footer Info */}
      <div className={`px-4 py-1 border-t text-[9px] font-black uppercase tracking-widest opacity-30 flex justify-between ${isDarkMode ? 'border-white/10' : 'border-black/5'}`}>
        <span>Nova OS Pro Debugging Environment</span>
        <span>Build 2025.1.0</span>
      </div>
    </div>
  );
};

export default DevTools;
