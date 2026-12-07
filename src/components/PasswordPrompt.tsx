import React, { useState } from 'react';

interface SavePromptData {
  token: string;
  domain: string;
  url: string;
  username: string;
  title: string;
  // No password field — password is stored in main process under the token
}

export default function PasswordPrompt({
  data,
  onSave,
  onDismiss,
}: {
  data: SavePromptData;
  onSave: (entry: SavePromptData, username: string) => void;
  onDismiss: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [username, setUsername] = useState(data.username);

  return (
    <div className="fixed bottom-10 right-4 z-50 w-80 bg-black/80 backdrop-blur-xl border border-white/20 rounded-2xl shadow-2xl p-4 animate-in slide-in-from-bottom-4">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-blue-500/20 flex items-center justify-center text-lg flex-shrink-0">
          🔑
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-white">Uložiť heslo?</p>
          <p className="text-xs text-white/50 truncate">{data.domain}</p>
        </div>
        <button onClick={onDismiss} className="text-white/30 hover:text-white text-lg leading-none">×</button>
      </div>

      <div className="mt-3 bg-white/5 rounded-xl p-3 space-y-1">
        {editing ? (
          <input
            value={username} onChange={e => setUsername(e.target.value)}
            className="w-full bg-white/10 rounded-lg px-2 py-1 text-white text-sm outline-none"
          />
        ) : (
          <div className="flex items-center justify-between">
            <p className="text-sm text-white/80 font-mono truncate">{username}</p>
            <button onClick={() => setEditing(true)} className="text-xs text-blue-400 hover:text-blue-300 ml-2">
              Upraviť
            </button>
          </div>
        )}
        {/* Password is NOT shown or stored in renderer — held by main process */}
        <p className="text-xs text-white/30 italic">Heslo je uložené bezpečne</p>
      </div>

      <div className="flex gap-2 mt-3">
        <button onClick={onDismiss}
          className="flex-1 py-2 text-sm text-white/50 hover:text-white bg-white/5 hover:bg-white/10 rounded-xl transition-colors">
          Nie
        </button>
        <button onClick={() => onSave(data, username)}
          className="flex-1 py-2 text-sm font-medium text-white bg-blue-500 hover:bg-blue-600 rounded-xl transition-colors">
          Uložiť
        </button>
      </div>
    </div>
  );
}
