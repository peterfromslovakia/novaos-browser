import React, { useState, useEffect, useCallback } from 'react';
import { ICONS } from '../constants';
import { invalidateApiKey } from '../services/claudeService';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDarkMode: boolean;
  onSettingsChange?: (key: string, value: unknown) => void;
}

type SettingsTab = 'general' | 'homepage' | 'search' | 'privacy' | 'appearance' | 'permissions' | 'ai' | 'network' | 'shortcuts';

interface QuickLink { id: string; name: string; url: string; icon: string; }
interface Settings { [key: string]: unknown; quickLinks?: QuickLink[]; }

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!value)}
      className={`w-12 h-6 rounded-full relative transition-colors ${value ? 'bg-green-500' : 'bg-gray-500/50'}`}>
      <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all shadow ${value ? 'right-1' : 'left-1'}`}/>
    </button>
  );
}

function Row({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between p-5 bg-white/5 rounded-2xl border border-white/10">
      <div>
        <p className="text-xs font-bold">{label}</p>
        {sub && <p className="text-[10px] opacity-40 mt-0.5">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

const SEARCH_ENGINES = [
  { id: 'google',     name: 'Google',     url: 'https://google.com/search?q=' },
  { id: 'duckduckgo', name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  { id: 'bing',       name: 'Bing',       url: 'https://bing.com/search?q=' },
  { id: 'ecosia',     name: 'Ecosia',     url: 'https://ecosia.org/search?q=' },
  { id: 'startpage',  name: 'Startpage',  url: 'https://startpage.com/search?q=' },
  { id: 'brave',      name: 'Brave',      url: 'https://search.brave.com/search?q=' },
];

const ACCENT_COLORS = [
  { id: 'blue',   cls: 'bg-blue-500' },
  { id: 'purple', cls: 'bg-purple-500' },
  { id: 'green',  cls: 'bg-green-500' },
  { id: 'red',    cls: 'bg-red-500' },
  { id: 'orange', cls: 'bg-orange-500' },
  { id: 'pink',   cls: 'bg-pink-500' },
];

interface FilterList { id: string; name: string; url: string; enabled: boolean; builtin?: boolean; }

const SettingsModal: React.FC<SettingsModalProps> = ({ isOpen, onClose, isDarkMode, onSettingsChange }) => {
  const [activeTab, setActiveTab]   = useState<SettingsTab>('general');
  const [settings, setSettings]     = useState<Settings>({});
  const [loaded, setLoaded]         = useState(false);
  const [newLink, setNewLink]       = useState({ name: '', url: '' });
  const [addingLink, setAddingLink] = useState(false);
  const [saved, setSaved]           = useState(false);
  const [updateProgress, setUpdateProgress] = useState<{ done: number; total: number; name?: string; status?: string } | null>(null);
  const [newListUrl, setNewListUrl]   = useState('');
  const [newListName, setNewListName] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [apiKeyHas, setApiKeyHas]     = useState(false);
  const nova = (window as any).nova;

  // Theme-aware input classes
  const inp = isDarkMode
    ? 'bg-white/10 border-white/20 text-white placeholder-white/30 focus:border-blue-400'
    : 'bg-black/5 border-black/15 text-gray-900 placeholder-gray-400 focus:border-blue-500';
  const sel = isDarkMode
    ? 'bg-white/10 border-white/20 text-white'
    : 'bg-black/5 border-black/15 text-gray-900';

  useEffect(() => {
    if (isOpen && !loaded) {
      nova.settings.getAll().then((s: Settings) => { setSettings(s); setLoaded(true); });
      nova.settings.hasApiKey?.().then((has: boolean) => setApiKeyHas(has));
    }
  }, [isOpen]);

  const set = useCallback(async (key: string, value: unknown) => {
    setSettings(prev => ({ ...prev, [key]: value }));
    await nova.settings.set(key, value);
    onSettingsChange?.(key, value);
    setSaved(true);
    setTimeout(() => setSaved(false), 1800);
  }, []);

  // Filter list progress listener
  useEffect(() => {
    if (!nova?.privacy) return;
    const handler = (d: any) => setUpdateProgress(d);
    nova.privacy.onUpdateProgress(handler);
    return () => nova.privacy.offUpdateProgress(handler);
  }, []);

  const filterLists: FilterList[] = (settings.filterLists as FilterList[]) || [];

  async function updateFilters() {
    setUpdateProgress({ done: 0, total: filterLists.filter(l => l.enabled !== false).length, status: 'start' });
    await nova.privacy.updateFilters();
  }

  async function toggleFilterList(id: string) {
    const updated = filterLists.map(l => l.id === id ? { ...l, enabled: !l.enabled } : l);
    await set('filterLists', updated);
  }

  async function removeFilterList(id: string) {
    const updated = filterLists.filter(l => l.id !== id);
    await set('filterLists', updated);
  }

  async function addFilterList() {
    if (!newListUrl) return;
    const url = newListUrl.trim();
    const name = newListName.trim() || url.split('/').pop()?.replace('.txt','') || 'Vlastný zoznam';
    const id = Date.now().toString();
    const updated = [...filterLists, { id, name, url, enabled: true, builtin: false }];
    await set('filterLists', updated);
    setNewListUrl('');
    setNewListName('');
  }

  const quickLinks: QuickLink[] = (settings.quickLinks as QuickLink[]) || [];

  async function addQuickLink() {
    if (!newLink.name || !newLink.url) return;
    const url = newLink.url.startsWith('http') ? newLink.url : 'https://' + newLink.url;
    const link: QuickLink = { id: Date.now().toString(), name: newLink.name, url, icon: newLink.name[0]?.toUpperCase() || '?' };
    const updated = [...quickLinks, link];
    await set('quickLinks', updated);
    setNewLink({ name: '', url: '' });
    setAddingLink(false);
  }

  async function removeQuickLink(id: string) {
    await set('quickLinks', quickLinks.filter(l => l.id !== id));
  }

  async function resetSettings() {
    await nova.settings.reset();
    const s = await nova.settings.getAll();
    setSettings(s);
  }

  if (!isOpen) return null;

  const menuItems: { id: SettingsTab; label: string; icon: React.ReactNode }[] = [
    { id: 'general',     label: 'Všeobecné',   icon: <ICONS.Home /> },
    { id: 'homepage',    label: 'Domovská str.', icon: <ICONS.Sun /> },
    { id: 'search',      label: 'Vyhľadávanie', icon: <ICONS.Sparkles /> },
    { id: 'privacy',     label: 'Súkromie',     icon: <ICONS.Shield /> },
    { id: 'appearance',  label: 'Vzhľad',       icon: <ICONS.Sun /> },
    { id: 'permissions', label: 'Povolenia',    icon: <ICONS.Shield /> },
    { id: 'ai',          label: 'Nova AI',      icon: <ICONS.Sparkles /> },
    { id: 'network',     label: 'Sieť',         icon: <ICONS.Wifi /> },
    { id: 'shortcuts',   label: 'Skratky',      icon: <ICONS.Settings /> },
  ];

  const g = isDarkMode ? 'dark-glass' : 'glass';

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/40 backdrop-blur-md animate-in fade-in duration-300">
      <div className={`${g} w-full max-w-4xl rounded-[3rem] shadow-[0_64px_128px_-32px_rgba(0,0,0,0.5)] overflow-hidden flex h-[700px] border border-white/50 animate-in zoom-in-95 duration-300`}>

        {/* Sidebar */}
        <div className={`w-56 border-r ${isDarkMode ? 'border-white/10' : 'border-black/5'} p-6 flex flex-col gap-1 overflow-y-auto`}>
          <div className="flex items-center gap-3 mb-6 px-2">
            <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-lg">
              <ICONS.Settings />
            </div>
            <h2 className="text-base font-black uppercase tracking-widest">Nastavenia</h2>
          </div>
          {menuItems.map(item => (
            <button key={item.id} onClick={() => setActiveTab(item.id)}
              className={`flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-xs font-bold transition-all text-left
                ${activeTab === item.id ? 'bg-blue-600 text-white shadow-lg' : 'hover:bg-black/5 opacity-60 hover:opacity-100'}`}>
              <span className="scale-75 flex-shrink-0">{item.icon}</span>
              {item.label}
            </button>
          ))}
          <div className="mt-auto pt-4">
            <button onClick={resetSettings} className="w-full text-[10px] text-red-400 hover:text-red-300 py-2">
              Obnoviť predvolené
            </button>
            <p className="text-[9px] text-center opacity-30 mt-1">Nova Pro v2025.1</p>
          </div>
        </div>

        {/* Content */}
        <div className={`flex-1 flex flex-col overflow-hidden ${isDarkMode ? 'bg-black/20' : 'bg-white/40'}`}>
          <div className={`flex items-center justify-between px-8 py-5 border-b ${isDarkMode ? 'border-white/10' : 'border-black/5'}`}>
            <div className="flex items-center gap-3">
              <h3 className="text-sm font-black uppercase tracking-[0.2em]">
                {menuItems.find(i => i.id === activeTab)?.label}
              </h3>
              <span className={`text-xs font-bold text-green-500 transition-opacity duration-300 ${saved ? 'opacity-100' : 'opacity-0'}`}>
                ✓ Uložené
              </span>
            </div>
            <button onClick={onClose} className="p-2 hover:bg-black/10 rounded-full transition-all">
              <ICONS.Close />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-7 space-y-6 no-scrollbar">

            {/* ── VŠEOBECNÉ ── */}
            {activeTab === 'general' && (
              <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Spustenie</h4>
                  <div className="space-y-2">
                    {[
                      { id: 'newTab',      label: 'Otvoriť novú kartu' },
                      { id: 'homepage',    label: 'Otvoriť domovskú stránku' },
                      { id: 'lastSession', label: 'Pokračovať kde som skončil' },
                    ].map(opt => (
                      <button key={opt.id} onClick={() => set('startupBehavior', opt.id)}
                        className={`w-full flex items-center gap-3 px-5 py-3.5 rounded-2xl border transition-all text-xs font-bold text-left
                          ${settings.startupBehavior === opt.id ? 'bg-blue-600/20 border-blue-500/50 text-blue-400' : 'bg-white/5 border-white/10 opacity-60 hover:opacity-100'}`}>
                        <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 ${settings.startupBehavior === opt.id ? 'border-blue-500 bg-blue-500' : 'border-gray-400'}`}/>
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Domovská stránka URL</h4>
                  <div className="flex gap-2">
                    <input
                      value={(settings.homepage as string) || ''}
                      onChange={e => set('homepage', e.target.value)}
                      placeholder="https://... alebo nova://home"
                      className={`flex-1 border rounded-xl px-4 py-3 text-sm outline-none ${inp}`}
                    />
                    <button onClick={() => set('homepage', 'nova://home')}
                      className="px-3 bg-white/10 hover:bg-white/20 rounded-xl text-xs text-white/60">Reset</button>
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Stiahnutia</h4>
                  <div className="space-y-2">
                    <Row label="Spýtať sa kde uložiť každý súbor">
                      <Toggle value={settings.askDownloadPath as boolean} onChange={v => set('askDownloadPath', v)} />
                    </Row>
                    <div className="bg-white/5 rounded-2xl border border-white/10 p-5">
                      <p className="text-xs font-bold mb-2">Priečinok pre stiahnutia</p>
                      <input
                        value={(settings.downloadPath as string) || ''}
                        onChange={e => set('downloadPath', e.target.value)}
                        placeholder="Predvolené: ~/Downloads"
                        className={`w-full border rounded-xl px-4 py-2.5 text-sm outline-none ${inp}`}
                      />
                    </div>
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Jazyk</h4>
                  <Row label="Jazyk prehliadača">
                    <select value={(settings.language as string) || 'sk'}
                      onChange={e => set('language', e.target.value)}
                      className={`border rounded-xl px-3 py-2 text-sm outline-none ${sel}`}>
                      <option value="sk">Slovenčina</option>
                      <option value="cs">Čeština</option>
                      <option value="en">English</option>
                      <option value="de">Deutsch</option>
                    </select>
                  </Row>
                </section>
              </div>
            )}

            {/* ── DOMOVSKÁ STRÁNKA ── */}
            {activeTab === 'homepage' && (
              <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                <section>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Rýchle prepojenia</h4>
                    <button onClick={() => setAddingLink(true)}
                      className="text-xs text-blue-400 hover:text-blue-300 font-bold">+ Pridať</button>
                  </div>

                  {addingLink && (
                    <div className="bg-blue-500/10 border border-blue-500/30 rounded-2xl p-4 mb-3 space-y-2">
                      <input value={newLink.name} onChange={e => setNewLink(p => ({ ...p, name: e.target.value }))}
                        placeholder="Názov (napr. Reddit)"
                        className={`w-full border rounded-xl px-3 py-2 text-sm outline-none ${inp}`} />
                      <input value={newLink.url} onChange={e => setNewLink(p => ({ ...p, url: e.target.value }))}
                        placeholder="URL (napr. reddit.com)"
                        onKeyDown={e => e.key === 'Enter' && addQuickLink()}
                        className={`w-full border rounded-xl px-3 py-2 text-sm outline-none ${inp}`} />
                      <div className="flex gap-2">
                        <button onClick={() => setAddingLink(false)} className="flex-1 py-2 bg-white/10 rounded-xl text-xs text-white/60">Zrušiť</button>
                        <button onClick={addQuickLink} className="flex-1 py-2 bg-blue-500 hover:bg-blue-600 rounded-xl text-xs font-bold text-white">Pridať</button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {quickLinks.map(link => (
                      <div key={link.id} className="flex items-center gap-3 bg-white/5 border border-white/10 rounded-2xl px-4 py-3">
                        <div className="w-8 h-8 bg-white/10 rounded-lg flex items-center justify-center text-sm font-bold text-white/70 flex-shrink-0">
                          {link.icon}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-bold text-white truncate">{link.name}</p>
                          <p className="text-xs text-white/40 truncate">{link.url}</p>
                        </div>
                        <button onClick={() => removeQuickLink(link.id)}
                          className="text-red-400/60 hover:text-red-400 px-2 py-1 rounded-lg text-xs">🗑</button>
                      </div>
                    ))}
                    {quickLinks.length === 0 && (
                      <p className="text-center text-white/30 text-sm py-6">Žiadne rýchle prepojenia</p>
                    )}
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Obsah domovskej stránky</h4>
                  <div className="space-y-2">
                    <Row label="Zobraziť rýchle prepojenia">
                      <Toggle value={settings.showQuickLinks !== false} onChange={v => set('showQuickLinks', v)} />
                    </Row>
                    <Row label="Zobraziť uvítaciu obrazovku" sub="Logo a nadpis NovaOS">
                      <Toggle value={settings.showWelcome !== false} onChange={v => set('showWelcome', v)} />
                    </Row>
                  </div>
                </section>
              </div>
            )}

            {/* ── VYHĽADÁVANIE ── */}
            {activeTab === 'search' && (
              <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Predvolený vyhľadávač</h4>
                  <div className="grid grid-cols-2 gap-2">
                    {SEARCH_ENGINES.map(e => (
                      <button key={e.id} onClick={() => set('searchEngine', e.id)}
                        className={`flex items-center gap-3 px-4 py-3 rounded-2xl border transition-all text-left
                          ${settings.searchEngine === e.id ? 'bg-blue-600/20 border-blue-500/50 text-blue-400' : 'bg-white/5 border-white/10 opacity-60 hover:opacity-100'}`}>
                        <div className="w-7 h-7 bg-white/10 rounded-lg flex items-center justify-center text-xs font-black">{e.name[0]}</div>
                        <span className="text-xs font-bold">{e.name}</span>
                      </button>
                    ))}
                  </div>
                </section>
                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Návrhy</h4>
                  <div className="space-y-2">
                    <Row label="Návrhy vyhľadávania" sub="Zobraziť návrhy od vyhľadávača">
                      <Toggle value={settings.searchSuggestions as boolean} onChange={v => set('searchSuggestions', v)} />
                    </Row>
                    <Row label="Návrhy v adresnom riadku" sub="História, záložky, rýchle prepojenia">
                      <Toggle value={settings.addressBarSuggestions as boolean} onChange={v => set('addressBarSuggestions', v)} />
                    </Row>
                  </div>
                </section>
              </div>
            )}

            {/* ── SÚKROMIE ── */}
            {activeTab === 'privacy' && (
              <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Blokovanie</h4>
                  <div className="space-y-2">
                    <Row label="Blokovanie reklám" sub="EasyList + uBlock filter lists">
                      <Toggle value={settings.blockAds as boolean} onChange={v => set('blockAds', v)} />
                    </Row>
                    <Row label="Blokovanie sledovačov" sub="EasyPrivacy + uBlock Privacy">
                      <Toggle value={settings.blockTrackers as boolean} onChange={v => set('blockTrackers', v)} />
                    </Row>
                    <Row label="Ochrana pred odtlačkom" sub="Skrýva UA Client Hints (Sec-CH-UA). Canvas/WebGL nie je zatiaľ blokované.">
                      <Toggle value={settings.blockFingerprint as boolean} onChange={v => set('blockFingerprint', v)} />
                    </Row>
                    <Row label="Povinné HTTPS" sub="Presmeruje HTTP → HTTPS. Pri nedostupnom HTTPS sa zobrazí varovanie a možnosť pokračovať.">
                      <Toggle value={settings.httpsOnly as boolean} onChange={v => set('httpsOnly', v)} />
                    </Row>
                    <Row label="Hlavička Do Not Track">
                      <Toggle value={settings.doNotTrack as boolean} onChange={v => set('doNotTrack', v)} />
                    </Row>
                  </div>
                </section>
                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">História & Cookies</h4>
                  <div className="space-y-2">
                    <Row label="Vymazať históriu pri zatvorení" sub="Cookies, cache a história prehliadania. Záložky, nastavenia a vault zostanú. Pri neodpovedajúcom renderereri sa história nemusí vymazať (2 s timeout).">
                      <Toggle value={settings.clearHistoryOnExit as boolean} onChange={v => set('clearHistoryOnExit', v)} />
                    </Row>
                    <Row label="Správanie cookies">
                      <select value={(settings.cookieBehavior as string) || 'standard'}
                        onChange={e => set('cookieBehavior', e.target.value)}
                        className={`border rounded-xl px-3 py-2 text-xs outline-none ${sel}`}>
                        <option value="standard">Štandardné</option>
                        <option value="strict">Prísne (blokovať 3rd party)</option>
                        <option value="custom">Vlastné</option>
                      </select>
                    </Row>
                  </div>
                </section>

                {/* ── Filter Lists ── */}
                <section>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest">Zoznamy filtrov</h4>
                    <button
                      onClick={updateFilters}
                      disabled={!!updateProgress && updateProgress.status !== 'done' && updateProgress.status !== 'error'}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500 hover:bg-blue-600 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition-all">
                      {updateProgress && updateProgress.status !== 'done' && updateProgress.status !== 'error'
                        ? '⏳ Aktualizujem...'
                        : '↻ Aktualizovať všetky'}
                    </button>
                  </div>

                  {/* Progress bar */}
                  {updateProgress && updateProgress.status !== 'done' && updateProgress.status !== 'error' && (
                    <div className={`mb-3 p-3 rounded-xl text-xs ${isDarkMode ? 'bg-white/5' : 'bg-black/5'}`}>
                      <div className="flex justify-between mb-1.5 opacity-70">
                        <span>{updateProgress.name || 'Sťahujem...'}</span>
                        <span>{updateProgress.done}/{updateProgress.total}</span>
                      </div>
                      <div className={`h-1.5 rounded-full overflow-hidden ${isDarkMode ? 'bg-white/10' : 'bg-black/10'}`}>
                        <div className="h-full bg-blue-500 rounded-full transition-all duration-300"
                          style={{ width: `${updateProgress.total ? (updateProgress.done / updateProgress.total) * 100 : 0}%` }} />
                      </div>
                    </div>
                  )}
                  {updateProgress?.status === 'done' && (
                    <div className="mb-3 text-xs text-green-500 font-semibold">✓ Všetky zoznamy aktualizované</div>
                  )}
                  {updateProgress?.status === 'error' && (
                    <div className="mb-3 text-xs text-red-400">⚠ Chyba pri aktualizácii</div>
                  )}

                  {/* List of filter lists */}
                  <div className={`rounded-2xl overflow-hidden border ${isDarkMode ? 'border-white/10' : 'border-black/8'}`}>
                    {filterLists.map((list, i) => (
                      <div key={list.id}
                        className={`flex items-center gap-3 px-4 py-3 ${i > 0 ? (isDarkMode ? 'border-t border-white/5' : 'border-t border-black/5') : ''} ${isDarkMode ? 'bg-white/3' : 'bg-black/2'}`}>
                        <Toggle value={list.enabled !== false} onChange={() => toggleFilterList(list.id)} />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-semibold truncate">{list.name}</div>
                          <div className="text-[10px] opacity-40 truncate">{list.url.replace('https://', '')}</div>
                        </div>
                        {!list.builtin && (
                          <button onClick={() => removeFilterList(list.id)}
                            className="text-red-400 hover:text-red-500 opacity-60 hover:opacity-100 transition-all p-1">
                            🗑
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Add custom list */}
                  <div className={`mt-3 p-4 rounded-2xl border ${isDarkMode ? 'border-white/10 bg-white/3' : 'border-black/8 bg-black/2'}`}>
                    <div className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">+ Pridať vlastný zoznam</div>
                    <div className="space-y-2">
                      <input value={newListName} onChange={e => setNewListName(e.target.value)}
                        placeholder="Názov (voliteľné)"
                        className={`w-full border rounded-xl px-3 py-2 text-xs outline-none ${inp}`} />
                      <div className="flex gap-2">
                        <input value={newListUrl} onChange={e => setNewListUrl(e.target.value)}
                          placeholder="https://example.com/filters.txt"
                          className={`flex-1 border rounded-xl px-3 py-2 text-xs outline-none ${inp}`} />
                        <button onClick={addFilterList} disabled={!newListUrl}
                          className="px-4 py-2 bg-blue-500 hover:bg-blue-600 disabled:opacity-40 text-white text-xs font-bold rounded-xl transition-all">
                          Pridať
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* ── VZHĽAD ── */}
            {activeTab === 'appearance' && (
              <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Farebná téma</h4>
                  <div className="grid grid-cols-2 gap-3">
                    <button onClick={() => { set('darkMode', false); onSettingsChange?.('darkMode', false); }}
                      className={`p-5 bg-white rounded-2xl flex flex-col items-center gap-3 border-2 transition-all ${!settings.darkMode ? 'border-blue-500' : 'border-transparent'}`}>
                      <div className="w-10 h-10 bg-blue-500 rounded-full flex items-center justify-center text-white"><ICONS.Sun /></div>
                      <span className="text-[10px] font-black uppercase text-gray-900">Light Mode</span>
                    </button>
                    <button onClick={() => { set('darkMode', true); onSettingsChange?.('darkMode', true); }}
                      className={`p-5 bg-gray-900 rounded-2xl flex flex-col items-center gap-3 border-2 transition-all ${settings.darkMode ? 'border-blue-500' : 'border-transparent'}`}>
                      <div className="w-10 h-10 bg-indigo-600 rounded-full flex items-center justify-center text-white"><ICONS.Moon /></div>
                      <span className="text-[10px] font-black uppercase text-white">Dark Mode</span>
                    </button>
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Farba zvýraznenia</h4>
                  <div className="flex gap-3">
                    {ACCENT_COLORS.map(c => (
                      <button key={c.id} onClick={() => set('accentColor', c.id)}
                        className={`w-9 h-9 ${c.cls} rounded-full transition-all ${settings.accentColor === c.id ? 'ring-4 ring-white scale-110' : 'opacity-60 hover:opacity-100'}`} />
                    ))}
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Rozloženie</h4>
                  <div className="space-y-2">
                    <Row label="Kompaktné karty" sub="Menšia výška záložiek">
                      <Toggle value={settings.compactTabs as boolean} onChange={v => set('compactTabs', v)} />
                    </Row>
                    <Row label="Veľkosť písma">
                      <select value={(settings.fontSize as string) || 'medium'}
                        onChange={e => set('fontSize', e.target.value)}
                        className={`border rounded-xl px-3 py-2 text-xs outline-none ${sel}`}>
                        <option value="small">Malé</option>
                        <option value="medium">Stredné</option>
                        <option value="large">Veľké</option>
                      </select>
                    </Row>
                  </div>
                </section>
              </div>
            )}

            {/* ── POVOLENIA ── */}
            {activeTab === 'permissions' && (
              <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                <p className="text-xs text-white/40">Predvolené povolenia pre všetky webové stránky. Pri "Opýtať sa" si môžeš zapamätať rozhodnutie pre konkrétnu stránku. MIDI, schránka (čítanie) a platby sú vždy zablokované.</p>
                {[
                  { key: 'defaultNotifications',  label: 'Oznámenia',           icon: '🔔' },
                  { key: 'defaultLocation',        label: 'Poloha',              icon: '📍' },
                  { key: 'defaultCamera',          label: 'Kamera',              icon: '📷' },
                  { key: 'defaultMicrophone',      label: 'Mikrofón',            icon: '🎤' },
                  { key: 'defaultScreenCapture',   label: 'Zdieľanie obrazovky', icon: '🖥' },
                  { key: 'defaultPopups',          label: 'Pop-up okná',         icon: '🪟' },
                ].map(p => (
                  <Row key={p.key} label={`${p.icon} ${p.label}`}>
                    <select value={(settings[p.key] as string) || (p.key === 'defaultScreenCapture' ? 'block' : 'ask')}
                      onChange={e => set(p.key, e.target.value)}
                      className={`border rounded-xl px-3 py-2 text-xs outline-none ${sel}`}>
                      <option value="allow">Vždy povoliť</option>
                      <option value="ask">Opýtať sa</option>
                      <option value="block">Vždy blokovať</option>
                    </select>
                  </Row>
                ))}
              </div>
            )}

            {/* ── AI ── */}
            {activeTab === 'ai' && (
              <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                <section>
                  <div className="p-6 bg-gradient-to-br from-indigo-500 via-purple-600 to-blue-700 rounded-[2rem] text-white shadow-2xl mb-4">
                    <h4 className="text-base font-black mb-1">Nova AI Assistant</h4>
                    <p className="text-xs opacity-80">Powered by Claude — integrovaný priamo do prehliadača</p>
                  </div>
                  <div className="space-y-2">
                    <Row label="Model">
                      <select value={(settings.aiModel as string) || 'claude-sonnet-4-5'}
                        onChange={e => set('aiModel', e.target.value)}
                        className={`border rounded-xl px-3 py-2 text-xs outline-none ${sel}`}>
                        <option value="claude-haiku-4-5">Claude Haiku (rýchly)</option>
                        <option value="claude-sonnet-4-5">Claude Sonnet (vyvážený)</option>
                        <option value="claude-opus-4-5">Claude Opus (najpresnejší)</option>
                      </select>
                    </Row>
                    <Row label="Súkromný režim AI" sub="Blokuje automatickú sumarizáciu stránky. Správy, ktoré píšeš do chatu, sa posielajú vždy.">
                      <Toggle value={settings.aiPrivateMode as boolean} onChange={v => set('aiPrivateMode', v)} />
                    </Row>
                    <Row label="História chatu">
                      <select value={(settings.aiContextWindow as string) || 'session'}
                        onChange={e => set('aiContextWindow', e.target.value)}
                        className={`border rounded-xl px-3 py-2 text-xs outline-none ${sel}`}>
                        <option value="session">Celá relácia (história chatu)</option>
                        <option value="none">Bez histórie (len aktuálna správa)</option>
                      </select>
                    </Row>
                  </div>
                </section>
                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">API Kľúč</h4>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      value={apiKeyInput}
                      onChange={e => setApiKeyInput(e.target.value)}
                      placeholder={apiKeyHas ? '••••••••••••••••' : 'sk-ant-...'}
                      className={`flex-1 border rounded-xl px-4 py-3 text-sm outline-none ${inp}`}
                    />
                    <button
                      onClick={async () => {
                        if (!apiKeyInput.trim()) return;
                        await nova.settings.setApiKey(apiKeyInput.trim());
                        invalidateApiKey();
                        setApiKeyHas(true);
                        setApiKeyInput('');
                        setSaved(true);
                        setTimeout(() => setSaved(false), 1800);
                      }}
                      className="px-4 py-3 rounded-xl bg-blue-500 text-white text-sm font-semibold hover:bg-blue-600 transition-colors"
                    >
                      Uložiť
                    </button>
                  </div>
                  <p className="text-[10px] text-white/30 mt-2">
                    {apiKeyHas ? 'API kľúč je uložený v systémovom úložisku (macOS Keychain).' : 'Kľúč sa uloží zašifrovaný v macOS Keychain.'}
                  </p>
                </section>
              </div>
            )}

            {/* ── SIEŤ ── */}
            {activeTab === 'network' && (
              <div className="space-y-6 animate-in slide-in-from-right-4 duration-300">
                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">DNS over HTTPS</h4>
                  <div className="space-y-2">
                    <Row label="Povoliť DNS over HTTPS" sub="Šifruje DNS požiadavky">
                      <Toggle value={settings.dnsOverHttps as boolean} onChange={v => set('dnsOverHttps', v)} />
                    </Row>
                    {settings.dnsOverHttps && (
                      <Row label="Poskytovateľ DNS">
                        <select value={(settings.dnsProvider as string) || 'cloudflare'}
                          onChange={e => set('dnsProvider', e.target.value)}
                          className={`border rounded-xl px-3 py-2 text-xs outline-none ${sel}`}>
                          <option value="cloudflare">Cloudflare (1.1.1.1)</option>
                          <option value="google">Google (8.8.8.8)</option>
                          <option value="quad9">Quad9 (9.9.9.9)</option>
                          <option value="custom">Vlastný</option>
                        </select>
                      </Row>
                    )}
                    {settings.dnsProvider === 'custom' && (
                      <input value={(settings.customDnsUrl as string) || ''}
                        onChange={e => set('customDnsUrl', e.target.value)}
                        placeholder="https://dns.example.com/dns-query"
                        className={`w-full border rounded-xl px-4 py-3 text-sm outline-none mt-2 ${inp}`} />
                    )}
                  </div>
                </section>
                <section>
                  <h4 className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-3">Proxy</h4>
                  <div className="space-y-2">
                    <Row label="Povoliť Proxy">
                      <Toggle value={settings.proxyEnabled as boolean} onChange={v => set('proxyEnabled', v)} />
                    </Row>
                    {settings.proxyEnabled && (
                      <input value={(settings.proxyUrl as string) || ''}
                        onChange={e => set('proxyUrl', e.target.value)}
                        placeholder="http://proxy:8080"
                        className={`w-full border rounded-xl px-4 py-3 text-sm outline-none ${inp}`} />
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* ── SKRATKY ── */}
            {activeTab === 'shortcuts' && (
              <div className="space-y-3 animate-in slide-in-from-right-4 duration-300">
                {[
                  { key: '⌘T',        desc: 'Nová karta' },
                  { key: '⌘W',        desc: 'Zatvoriť kartu' },
                  { key: '⌘L',        desc: 'Zameranie na adresný riadok' },
                  { key: '⌘R',        desc: 'Obnoviť stránku' },
                  { key: '⌘⇧R',      desc: 'Tvrdé obnovenie (bez cache)' },
                  { key: '⌘←  /  ⌘→', desc: 'Naspäť / Dopredu' },
                  { key: '⌘D',        desc: 'Pridať záložku' },
                  { key: '⌘F',        desc: 'Hľadať na stránke' },
                  { key: '⌘⌥I',      desc: 'Vývojárske nástroje' },
                  { key: '⌘⇧P',      desc: 'Password Vault' },
                  { key: '⌘K',        desc: 'Nova AI Asistent' },
                  { key: '⌘⇧N',      desc: 'Súkromné okno' },
                ].map(s => (
                  <div key={s.key} className="flex items-center justify-between px-5 py-3 bg-white/5 rounded-2xl border border-white/10">
                    <span className="text-xs text-white/70">{s.desc}</span>
                    <kbd className="px-3 py-1 bg-white/10 rounded-lg text-xs font-mono text-white/80">{s.key}</kbd>
                  </div>
                ))}
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
