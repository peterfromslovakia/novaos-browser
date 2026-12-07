import React, { useEffect, useState } from 'react';
import PasswordVault from '../src/components/PasswordVault';
import PasswordPrompt from '../src/components/PasswordPrompt';

interface VaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDarkMode: boolean;
}

interface SavePromptData {
  token: string;    // main-process token; password held server-side
  domain: string;
  url: string;
  username: string;
  title: string;
  // Note: no password field — password is stored in main process under the token
}

export default function VaultModal({ isOpen, onClose, isDarkMode }: VaultModalProps) {
  const [savePrompt, setSavePrompt] = useState<SavePromptData | null>(null);
  const nova = (window as any).nova;

  // Listen for auto-save prompts from BrowserView pages
  useEffect(() => {
    if (!nova?.vault) return;
    const cb = (data: SavePromptData) => setSavePrompt(data);
    nova.vault.onSavePrompt(cb);
    return () => nova.vault.offSavePrompt(cb);
  }, []);

  async function handleSave(data: SavePromptData, editedUsername: string) {
    const status = await nova.vault.status();
    if (status.locked) {
      setSavePrompt(null);
      return;
    }
    // Send token + optionally edited username; main process retrieves password from its store
    await nova.vault.confirmSavePrompt(data.token, editedUsername);
    setSavePrompt(null);
  }

  return (
    <>
      {/* Save prompt — shown regardless of vault panel state */}
      {savePrompt && (
        <PasswordPrompt
          data={savePrompt}
          onSave={(data, username) => handleSave(data, username)}
          onDismiss={() => setSavePrompt(null)}
        />
      )}

      {/* Vault panel */}
      {isOpen && (
        <div className="fixed inset-0 z-40 flex items-stretch justify-end pointer-events-none">
          <div
            className="w-80 h-full bg-black/70 backdrop-blur-2xl border-l border-white/10 shadow-2xl pointer-events-auto flex flex-col"
            style={{ marginTop: '88px', marginBottom: '36px', borderRadius: '0 0 0 16px' }}
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <span className="text-white/80 text-sm font-semibold">Password Vault</span>
              <button onClick={onClose} className="text-white/40 hover:text-white text-xl leading-none">×</button>
            </div>
            <div className="flex-1 overflow-hidden">
              <PasswordVault onClose={onClose} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
