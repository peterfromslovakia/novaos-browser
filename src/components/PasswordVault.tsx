import React, { useState, useEffect, useCallback } from 'react';

interface VaultEntry {
  id: string;
  domain: string;
  url: string;
  username: string;
  password: string; // '••••••••' when locked
  totpSecret?: string;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

interface VaultStatus {
  exists: boolean;
  locked: boolean;
  touchIdAvailable: boolean;
  touchIdKeyStored: boolean;
}

interface TOTPInfo { code: string; remaining: number; }

type View = 'unlock' | 'list' | 'entry' | 'newEntry' | 'setup';

export default function PasswordVault({ onClose }: { onClose: () => void }) {
  const [status, setStatus]       = useState<VaultStatus | null>(null);
  const [view, setView]           = useState<View>('unlock');
  const [entries, setEntries]     = useState<VaultEntry[]>([]);
  const [selected, setSelected]   = useState<VaultEntry | null>(null);
  const [search, setSearch]       = useState('');
  const [masterPwd, setMasterPwd] = useState('');
  const [error, setError]         = useState('');
  const [loading, setLoading]     = useState(false);
  const [showPwd, setShowPwd]     = useState<Record<string, boolean>>({});
  const [totp, setTotp]           = useState<Record<string, TOTPInfo>>({});
  const [newEntry, setNewEntry]   = useState({ domain: '', url: '', username: '', password: '', notes: '' });
  const [genPwd, setGenPwd]       = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [revealedPwd, setRevealedPwd]     = useState<Record<string, string>>({});

  const nova = (window as any).nova;

  const loadEntries = useCallback(async () => {
    const r = await nova.vault.getEntries();
    if (r.ok) { setEntries(r.entries); setView('list'); }
  }, []);

  const loadStatus = useCallback(async () => {
    const s = await nova.vault.status();
    setStatus(s);
    if (s.exists && !s.locked) {
      await loadEntries();
    } else {
      setView(s.exists ? 'unlock' : 'setup');
    }
  }, [loadEntries]);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  // Auto-lock event
  useEffect(() => {
    const cb = () => { setView('unlock'); setEntries([]); loadStatus(); };
    nova.vault.onLocked(cb);
    return () => nova.vault.offLocked(cb);
  }, []);

  // TOTP ticker
  useEffect(() => {
    const interval = setInterval(async () => {
      for (const e of entries) {
        if (e.totpSecret || e.id) {
          const r = await nova.vault.getTOTPCode(e.id).catch(() => null);
          if (r?.ok) setTotp(prev => ({ ...prev, [e.id]: { code: r.code, remaining: r.remaining } }));
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [entries]);

  async function handleUnlock(useTouchID = false) {

    setLoading(true); setError('');
    try {
      const r = useTouchID
        ? await nova.vault.unlockTouchID()
        : await nova.vault.unlock(masterPwd);
      if (r.ok) { setMasterPwd(''); await loadEntries(); }
      else setError(r.error || 'Chyba odomknutia');
    } finally { setLoading(false); }
  }

  async function handleCreate() {
    if (!masterPwd || masterPwd.length < 8) { setError('Heslo musí mať aspoň 8 znakov'); return; }
    setLoading(true); setError('');
    const r = await nova.vault.create(masterPwd);
    if (r.ok) { setMasterPwd(''); await loadEntries(); }
    else setError(r.error);
    setLoading(false);
  }

  async function handleSaveEntry() {
    if (!newEntry.domain || !newEntry.username || !newEntry.password) {
      setError('Vyplň doménu, meno a heslo'); return;
    }
    setLoading(true);
    const r = await nova.vault.saveEntry({ ...newEntry, id: selected?.id || crypto.randomUUID() });
    if (r.ok) { await loadEntries(); setSelected(null); setNewEntry({ domain: '', url: '', username: '', password: '', notes: '' }); }
    else setError(r.error);
    setLoading(false);
  }

  async function handleDelete(id: string) {
    await nova.vault.deleteEntry(id);
    await loadEntries();
    setSelected(null);
  }

  async function copyPassword(id: string) {
    const r = await nova.vault.getPassword(id);
    if (r.ok) navigator.clipboard.writeText(r.password);
  }

  async function revealPassword(id: string) {
    if (revealedPwd[id]) {
      setRevealedPwd(p => { const n = { ...p }; delete n[id]; return n; });
    } else {
      const r = await nova.vault.getPassword(id);
      if (r.ok) setRevealedPwd(p => ({ ...p, [id]: r.password }));
    }
  }

  async function generatePassword() {
    const r = await nova.vault.generatePassword(20);
    setGenPwd(r.password);
    setNewEntry(prev => ({ ...prev, password: r.password }));
  }

  const filtered = entries.filter(e =>
    e.domain.includes(search) || e.username.includes(search)
  );

  // ── Setup / First use ──────────────────────────────────────────────────────
  if (view === 'setup') return (
    <div className="flex flex-col h-full p-6 gap-4">
      <h2 className="text-lg font-semibold text-white">Nastaviť Password Vault</h2>
      <p className="text-sm text-white/60">Vytvor hlavné heslo. Bez neho sa k trezoru nedostaneš.</p>
      <input
        type="password" placeholder="Hlavné heslo (min. 8 znakov)"
        value={masterPwd} onChange={e => setMasterPwd(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && handleCreate()}
        className="bg-white/10 border border-white/20 rounded-xl px-4 py-3 text-white placeholder-white/40 outline-none focus:border-blue-400"
      />
      {error && <p className="text-red-400 text-sm">{error}</p>}
      <button onClick={handleCreate} disabled={loading}
        className="bg-blue-500 hover:bg-blue-600 text-white rounded-xl py-3 font-medium transition-colors disabled:opacity-50">
        {loading ? 'Vytváram...' : 'Vytvoriť trezor'}
      </button>
    </div>
  );

  // ── Unlock ─────────────────────────────────────────────────────────────────
  if (view === 'unlock') return (
    <div className="flex flex-col h-full p-6 gap-4">
      <div className="flex items-center gap-3">
        <span className="text-3xl">🔒</span>
        <div>
          <h2 className="text-lg font-semibold text-white">Password Vault</h2>
          <p className="text-xs text-white/50">Trezor je uzamknutý</p>
        </div>
      </div>

      {status?.touchIdAvailable && status?.touchIdKeyStored && (
        <button onClick={() => handleUnlock(true)} disabled={loading}
          className="flex items-center justify-center gap-2 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl py-3 transition-colors">
          <span className="text-xl">👆</span> Odomknúť cez Touch ID
        </button>
      )}

      <div className="flex items-center gap-2 text-white/30 text-xs">
        <div className="flex-1 h-px bg-white/20"/> alebo <div className="flex-1 h-px bg-white/20"/>
      </div>

      <input
        type="password" placeholder="Hlavné heslo"
        value={masterPwd} onChange={e => setMasterPwd(e.target.value)}
        onKeyDown={e => e.key === 'Enter' && handleUnlock()}
        className="bg-white/10 border border-white/20 rounded-xl px-4 py-3 text-white placeholder-white/40 outline-none focus:border-blue-400"
      />
      {error && <p className="text-red-400 text-sm">{error}</p>}
      <button onClick={() => handleUnlock()} disabled={loading}
        className="bg-blue-500 hover:bg-blue-600 text-white rounded-xl py-3 font-medium transition-colors disabled:opacity-50">
        {loading ? 'Odomykám...' : 'Odomknúť'}
      </button>
    </div>
  );

  // ── Entry form (new/edit) ──────────────────────────────────────────────────
  if (view === 'newEntry') return (
    <div className="flex flex-col h-full p-4 gap-3 overflow-y-auto">
      <div className="flex items-center gap-2">
        <button onClick={() => setView('list')} className="text-white/50 hover:text-white text-xl">←</button>
        <h2 className="text-base font-semibold text-white">{selected ? 'Upraviť' : 'Nové heslo'}</h2>
      </div>
      {(['domain','url','username'] as const).map(field => (
        <div key={field}>
          <label className="text-xs text-white/50 uppercase tracking-wide">{field === 'domain' ? 'Doména' : field === 'url' ? 'URL' : 'Používateľ'}</label>
          <input
            value={newEntry[field]} onChange={e => setNewEntry(p => ({ ...p, [field]: e.target.value }))}
            className="w-full mt-1 bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-white placeholder-white/30 outline-none focus:border-blue-400 text-sm"
            placeholder={field === 'domain' ? 'google.com' : field === 'url' ? 'https://...' : 'email@example.com'}
          />
        </div>
      ))}
      <div>
        <label className="text-xs text-white/50 uppercase tracking-wide">Heslo</label>
        <div className="flex gap-2 mt-1">
          <input
            type={showPwd['new'] ? 'text' : 'password'}
            value={newEntry.password} onChange={e => setNewEntry(p => ({ ...p, password: e.target.value }))}
            className="flex-1 bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-400 text-sm font-mono"
          />
          <button onClick={() => setShowPwd(p => ({ ...p, new: !p['new'] }))}
            className="px-3 bg-white/10 rounded-lg text-white/60 hover:text-white text-sm">
            {showPwd['new'] ? '🙈' : '👁'}
          </button>
          <button onClick={generatePassword} className="px-3 bg-purple-500/30 hover:bg-purple-500/50 rounded-lg text-purple-300 text-sm">
            ⚡
          </button>
        </div>
        {genPwd && <p className="text-xs text-white/40 mt-1 font-mono break-all">{genPwd}</p>}
      </div>
      <div>
        <label className="text-xs text-white/50 uppercase tracking-wide">Poznámky</label>
        <textarea value={newEntry.notes} onChange={e => setNewEntry(p => ({ ...p, notes: e.target.value }))}
          className="w-full mt-1 bg-white/10 border border-white/20 rounded-lg px-3 py-2 text-white outline-none focus:border-blue-400 text-sm resize-none h-16"
        />
      </div>
      {error && <p className="text-red-400 text-sm">{error}</p>}
      <button onClick={handleSaveEntry} disabled={loading}
        className="bg-blue-500 hover:bg-blue-600 text-white rounded-xl py-3 font-medium transition-colors disabled:opacity-50">
        {loading ? 'Ukladám...' : 'Uložiť'}
      </button>
    </div>
  );

  // ── Entry detail ───────────────────────────────────────────────────────────
  if (view === 'entry' && selected) return (
    <div className="flex flex-col h-full overflow-y-auto p-4 gap-4">
      <div className="flex items-center gap-2">
        <button onClick={() => { setSelected(null); setConfirmDelete(null); setRevealedPwd({}); setView('list'); }}
          className="text-white/50 hover:text-white text-xl">←</button>
        <div className="flex-1">
          <h2 className="text-base font-semibold text-white">{selected.domain}</h2>
          <p className="text-xs text-white/40">{selected.username}</p>
        </div>
        <button onClick={() => { setNewEntry({ domain: selected.domain, url: selected.url || '', username: selected.username, password: '', notes: selected.notes || '' }); setView('newEntry'); }}
          className="text-white/50 hover:text-white text-sm px-2 py-1 rounded-lg bg-white/10">
          Upraviť
        </button>
      </div>

      {/* Username */}
      <div className="flex gap-2">
        <div className="flex-1 bg-white/5 rounded-xl p-3 min-w-0">
          <p className="text-xs text-white/40 mb-1">Používateľ</p>
          <p className="text-sm text-white font-mono break-all">{selected.username}</p>
        </div>
        <button onClick={() => navigator.clipboard.writeText(selected.username)}
          title="Kopírovať"
          className="px-3 bg-white/10 hover:bg-white/20 rounded-xl text-white/60">📋</button>
      </div>

      {/* Password */}
      <div className="flex gap-2">
        <div className="flex-1 bg-white/5 rounded-xl p-3 min-w-0">
          <p className="text-xs text-white/40 mb-1">Heslo</p>
          <p className="text-sm text-white font-mono break-all">
            {revealedPwd[selected.id] ?? '••••••••••••'}
          </p>
        </div>
        <button onClick={() => revealPassword(selected.id)}
          title={revealedPwd[selected.id] ? 'Skryť' : 'Zobraziť'}
          className="px-3 bg-white/10 hover:bg-white/20 rounded-xl text-white/60">
          {revealedPwd[selected.id] ? '🙈' : '👁'}
        </button>
        <button onClick={() => copyPassword(selected.id)}
          title="Kopírovať heslo"
          className="px-3 bg-blue-500/30 hover:bg-blue-500/50 rounded-xl text-blue-300">📋</button>
      </div>

      {/* TOTP */}
      {totp[selected.id] && (
        <div className="bg-white/5 rounded-xl p-3">
          <p className="text-xs text-white/40 mb-1">2FA kód</p>
          <div className="flex items-center gap-3">
            <p className="text-2xl font-mono font-bold text-green-400 tracking-widest">{totp[selected.id].code}</p>
            <div className="flex-1">
              <div className="bg-white/10 rounded-full h-1.5 overflow-hidden">
                <div className="bg-green-400 h-full transition-all duration-1000"
                  style={{ width: `${(totp[selected.id].remaining / 30) * 100}%` }}/>
              </div>
              <p className="text-xs text-white/30 mt-0.5">{totp[selected.id].remaining}s</p>
            </div>
            <button onClick={() => navigator.clipboard.writeText(totp[selected.id].code)}
              className="text-white/50 hover:text-white">📋</button>
          </div>
        </div>
      )}

      {selected.notes && (
        <div className="bg-white/5 rounded-xl p-3">
          <p className="text-xs text-white/40 mb-1">Poznámky</p>
          <p className="text-sm text-white/70">{selected.notes}</p>
        </div>
      )}

      {/* Delete — inline confirm, no dialog */}
      <div className="mt-4 border-t border-white/10 pt-4">
        {confirmDelete === selected.id ? (
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3">
            <p className="text-sm text-red-300 mb-3">Naozaj zmazať heslo pre <strong>{selected.domain}</strong>?</p>
            <div className="flex gap-2">
              <button onClick={() => setConfirmDelete(null)}
                className="flex-1 py-2 text-sm text-white/60 bg-white/10 hover:bg-white/20 rounded-lg transition-colors">
                Zrušiť
              </button>
              <button onClick={() => handleDelete(selected.id)}
                className="flex-1 py-2 text-sm font-medium text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors">
                Áno, zmazať
              </button>
            </div>
          </div>
        ) : (
          <button onClick={() => setConfirmDelete(selected.id)}
            className="w-full text-red-400 hover:bg-red-500/10 border border-red-500/20 rounded-xl py-2.5 text-sm transition-colors">
            🗑 Zmazať heslo
          </button>
        )}
      </div>
    </div>
  );

  // ── List ───────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-4 border-b border-white/10">
        <div className="flex items-center gap-2 mb-3">
          <span className="text-xl">🔓</span>
          <h2 className="text-base font-semibold text-white flex-1">Password Vault</h2>
          <button onClick={() => nova.vault.lock()} className="text-white/40 hover:text-white text-xs px-2 py-1 rounded-lg bg-white/10">
            Zamknúť
          </button>
        </div>
        <input
          value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Hľadať..."
          className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-white placeholder-white/40 outline-none focus:border-blue-400 text-sm"
        />
      </div>

      {/* Entries */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-white/40 text-sm">
            {search ? 'Nič nenájdené' : 'Žiadne uložené heslá'}
          </div>
        ) : filtered.map(e => (
          <div key={e.id} className="flex items-center border-b border-white/5 group">
            <button onClick={() => { setSelected(e); setConfirmDelete(null); setRevealedPwd({}); setView('entry'); }}
              className="flex-1 flex items-center gap-3 px-4 py-3 hover:bg-white/10 transition-colors text-left min-w-0">
              <div className="w-8 h-8 rounded-full bg-white/10 flex-shrink-0 flex items-center justify-center text-sm font-bold text-white/70">
                {e.domain[0]?.toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white font-medium truncate">{e.domain}</p>
                <p className="text-xs text-white/40 truncate">{e.username}</p>
              </div>
              {totp[e.id] && <span className="text-green-400 text-xs font-mono flex-shrink-0">{totp[e.id].code}</span>}
              <span className="text-white/20 flex-shrink-0">›</span>
            </button>
            {/* Quick delete — viditeľné pri hover */}
            <button
              onClick={() => { setSelected(e); setConfirmDelete(e.id); setView('entry'); }}
              title="Zmazať"
              className="opacity-0 group-hover:opacity-100 px-3 py-3 text-red-400/60 hover:text-red-400 transition-all flex-shrink-0">
              🗑
            </button>
          </div>
        ))}
      </div>

      {/* Add button */}
      <div className="p-4 border-t border-white/10">
        <button onClick={() => { setSelected(null); setNewEntry({ domain: '', url: '', username: '', password: '', notes: '' }); setGenPwd(''); setView('newEntry'); }}
          className="w-full bg-blue-500 hover:bg-blue-600 text-white rounded-xl py-3 font-medium transition-colors text-sm">
          + Pridať heslo
        </button>
      </div>
    </div>
  );
}
