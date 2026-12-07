// NovaOS Password Manager — Zero-Knowledge, AES-256-GCM, Argon2id, Touch ID
'use strict';
const { ipcMain, systemPreferences, safeStorage, app, powerMonitor } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const argon2 = require('argon2');

// ── Paths ────────────────────────────────────────────────────────────────────
function vaultPath() { return path.join(app.getPath('userData'), 'nova-vault.enc'); }
function keyPath()   { return path.join(app.getPath('userData'), 'nova-vault-key.enc'); }

// ── State (in-memory only, never persisted in plain text) ────────────────────
let vaultKey   = null;   // Buffer(32) — AES-256 key, cleared on lock
let vaultData  = null;   // { entries: [], settings: {} }
let mainWindow = null;
let lockTimer  = null;
const AUTO_LOCK_MS = 5 * 60 * 1000; // 5 minút nečinnosti

// ── TOTP (native — no external dep) ─────────────────────────────────────────
function totpGenerate(secret, timeStep = 30) {
  const b32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secret.replace(/=+$/,'').toUpperCase()) {
    const i = b32.indexOf(c); if (i < 0) continue;
    bits += i.toString(2).padStart(5,'0');
  }
  const key = Buffer.alloc(Math.floor(bits.length / 8));
  for (let i = 0; i < key.length; i++) key[i] = parseInt(bits.substr(i*8,8),2);

  const counter = Math.floor(Date.now() / 1000 / timeStep);
  const cb = Buffer.alloc(8); cb.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(cb).digest();
  const off = hmac[hmac.length-1] & 0x0f;
  const code = ((hmac[off]&0x7f)<<24|(hmac[off+1]&0xff)<<16|(hmac[off+2]&0xff)<<8|(hmac[off+3]&0xff)) % 1000000;
  return { code: code.toString().padStart(6,'0'), remaining: timeStep - (Math.floor(Date.now()/1000) % timeStep) };
}

function totpVerify(token, secret) {
  const { code } = totpGenerate(secret);
  return token === code;
}

function generateTOTPSecret() {
  const b32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  return Array.from(crypto.randomBytes(20)).map(b => b32[b & 31]).join('');
}

// ── AES-256-GCM ──────────────────────────────────────────────────────────────
function aesEncrypt(key, plaintext) {
  const iv  = crypto.randomBytes(12);
  const c   = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(plaintext, 'utf8'), c.final()]);
  return { iv, enc, tag: c.getAuthTag() };
}

function aesDecrypt(key, iv, enc, tag) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

// ── Argon2id key derivation ──────────────────────────────────────────────────
async function deriveKey(password, salt) {
  return argon2.hash(password, {
    type: argon2.argon2id,
    salt,
    hashLength: 32,
    memoryCost: 65536,  // 64 MB
    timeCost: 3,
    parallelism: 1,
    raw: true,
  });
}

// ── Vault file I/O ───────────────────────────────────────────────────────────
function saveVaultToDisk() {
  if (!vaultKey || !vaultData) return;
  const json = JSON.stringify(vaultData);
  const { iv, enc, tag } = aesEncrypt(vaultKey, json);
  const payload = { v: 1, iv: iv.toString('base64'), enc: enc.toString('base64'), tag: tag.toString('base64') };
  const p = vaultPath();
  fs.writeFileSync(p, JSON.stringify(payload), { encoding: 'utf8', mode: 0o600 });
  try { fs.chmodSync(p, 0o600); } catch {}
}

async function loadVaultFromDisk(key) {
  const raw = JSON.parse(fs.readFileSync(vaultPath(), 'utf8'));
  const json = aesDecrypt(
    key,
    Buffer.from(raw.iv, 'base64'),
    Buffer.from(raw.enc, 'base64'),
    Buffer.from(raw.tag, 'base64'),
  );
  return JSON.parse(json);
}

// ── Auto-lock ────────────────────────────────────────────────────────────────
function resetAutoLock() {
  if (lockTimer) clearTimeout(lockTimer);
  lockTimer = setTimeout(lock, AUTO_LOCK_MS);
}

function lock() {
  vaultKey  = null;
  vaultData = null;
  if (lockTimer) clearTimeout(lockTimer);
  lockTimer = null;
  mainWindow?.webContents.send('vault:locked');
  console.log('🔒 NovaOS Vault: locked');
}

// ── Touch ID ─────────────────────────────────────────────────────────────────
function isTouchIDAvailable() {
  try { return systemPreferences.canPromptTouchID?.() ?? false; } catch { return false; }
}

async function promptTouchID() {
  await systemPreferences.promptTouchID('NovaOS: Odomknúť Password Vault');
}

// Store/retrieve vault key via safeStorage (macOS Keychain under the hood)
function storeKeySecurely(key) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('safeStorage unavailable');
  const enc = safeStorage.encryptString(key.toString('base64'));
  const p = keyPath();
  fs.writeFileSync(p, enc, { mode: 0o600 });
  try { fs.chmodSync(p, 0o600); } catch {}
}

function retrieveKeySecurely() {
  if (!fs.existsSync(keyPath())) return null;
  const enc = fs.readFileSync(keyPath());
  return Buffer.from(safeStorage.decryptString(enc), 'base64');
}

// ── Password generator ────────────────────────────────────────────────────────
function generatePassword(length = 20) {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%&*';
  return Array.from({ length }, () => chars[crypto.randomInt(chars.length)]).join('');
}

// ── Sender guard — only mainWindow may call sensitive vault IPC ──────────────
function isTrustedSender(event) {
  return mainWindow && event.sender === mainWindow.webContents;
}

// ── Startup recovery: complete interrupted master-password change ──────────────
function recoverIfNeeded() {
  const p     = vaultPath();
  const mp    = p + '.meta';
  const pNew  = p + '.new';
  const mpNew = mp + '.new';
  const pBak  = p + '.bak';
  const mpBak = mp + '.bak';

  if (fs.existsSync(pNew) && fs.existsSync(mpNew)) {
    // Both .new files exist: crash before or during the rename pair — complete the swap
    try {
      if (fs.existsSync(p))  fs.renameSync(p,  pBak);
      if (fs.existsSync(mp)) fs.renameSync(mp, mpBak);
      fs.renameSync(pNew,  p);
      fs.renameSync(mpNew, mp);
      try { fs.chmodSync(p, 0o600); fs.chmodSync(mp, 0o600); } catch {}
      try { fs.unlinkSync(pBak);  } catch {}
      try { fs.unlinkSync(mpBak); } catch {}
      console.log('✅ NovaOS Vault: recovered interrupted master password change');
    } catch (e) {
      console.error('⚠️ NovaOS Vault: recovery failed:', e.message);
    }
  } else if (!fs.existsSync(pNew) && fs.existsSync(mpNew)) {
    // Crash F: vault rename completed (p has new content, encrypted with newKey)
    // but meta rename did not (mp still has old salt) — vault is inconsistent.
    // Complete the meta rename so the salt matches the vault content.
    try {
      fs.renameSync(mpNew, mp);
      try { fs.chmodSync(mp, 0o600); } catch {}
      try { fs.unlinkSync(pBak);  } catch {}
      try { fs.unlinkSync(mpBak); } catch {}
      console.log('✅ NovaOS Vault: completed interrupted meta rename (Crash F recovery)');
    } catch (e) {
      // renameSync failed — restore old vault from backup so old password still works
      console.error('⚠️ NovaOS Vault: Crash F recovery failed, restoring backup:', e.message);
      if (fs.existsSync(pBak))  try { fs.copyFileSync(pBak,  p);  } catch {}
      if (fs.existsSync(mpBak)) try { fs.copyFileSync(mpBak, mp); } catch {}
    }
  }
}

// ── IPC handlers ──────────────────────────────────────────────────────────────
function setupIPC() {
  // Status — requires trusted sender (reveals vault existence + TouchID state)
  ipcMain.handle('vault:status', (event) => {
    if (!isTrustedSender(event)) return { exists: false, locked: true, touchIdAvailable: false, touchIdKeyStored: false };
    return {
      exists: fs.existsSync(vaultPath()),
      locked: !vaultKey,
      touchIdAvailable: isTouchIDAvailable(),
      touchIdKeyStored: fs.existsSync(keyPath()),
    };
  });

  // Create new vault
  ipcMain.handle('vault:create', async (event, { masterPassword }) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    try {
      const salt = crypto.randomBytes(32);
      const key  = await deriveKey(masterPassword, salt);
      vaultKey  = key;
      vaultData = { entries: [], createdAt: Date.now() };
      saveVaultToDisk();
      // Salt is public (not secret) — store alongside vault for future unlocks
      const mp = vaultPath() + '.meta';
      fs.writeFileSync(mp, JSON.stringify({ salt: salt.toString('base64'), v: 1 }), { mode: 0o600 });
      try { fs.chmodSync(mp, 0o600); } catch {}
      storeKeySecurely(key);
      resetAutoLock();
      console.log('✅ NovaOS Vault: created');
      return { ok: true };
    } catch (e) { return { ok: false, error: e.message }; }
  });

  // Unlock with master password
  ipcMain.handle('vault:unlock', async (event, { masterPassword }) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    try {
      const meta  = JSON.parse(fs.readFileSync(vaultPath() + '.meta', 'utf8'));
      const salt  = Buffer.from(meta.salt, 'base64');
      const key   = await deriveKey(masterPassword, salt);
      const data  = await loadVaultFromDisk(key); // throws if wrong key
      vaultKey  = key;
      vaultData = data;
      resetAutoLock();
      console.log('✅ NovaOS Vault: unlocked (password)');
      return { ok: true };
    } catch (e) { return { ok: false, error: 'Nesprávne heslo' }; }
  });

  // Unlock with Touch ID
  ipcMain.handle('vault:unlockTouchID', async (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    try {
      await promptTouchID();
      const key  = retrieveKeySecurely();
      if (!key) return { ok: false, error: 'Touch ID kľúč nie je uložený' };
      vaultData  = await loadVaultFromDisk(key);
      vaultKey   = key;
      resetAutoLock();
      console.log('✅ NovaOS Vault: unlocked (Touch ID)');
      return { ok: true };
    } catch (e) { return { ok: false, error: 'Touch ID zlyhalo' }; }
  });

  // Lock
  ipcMain.handle('vault:lock', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    lock(); return { ok: true };
  });

  // Get all entries (only when unlocked)
  ipcMain.handle('vault:getEntries', (event) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    if (!vaultKey) return { ok: false, error: 'Vault uzamknutý' };
    resetAutoLock();
    return { ok: true, entries: (vaultData?.entries || []).map(e => ({ ...e, password: '••••••••' })) };
  });

  // Get entries for domain (auto-fill) — trusted sender only
  // Returns safe fields only — no passwords, no TOTP secrets
  ipcMain.handle('vault:getForDomain', (event, { domain }) => {
    if (!isTrustedSender(event)) return { ok: false, entries: [] };
    if (!vaultKey || !domain) return { ok: false, entries: [] };
    resetAutoLock();
    // Exact hostname match only (www already stripped by callers)
    const matches = (vaultData?.entries || []).filter(e => e.domain === domain);
    return { ok: true, entries: matches.map(e => ({ id: e.id, username: e.username, domain: e.domain })) };
  });

  // Get decrypted password for entry (for copy or fill) — trusted sender only
  ipcMain.handle('vault:getPassword', (event, { id }) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    if (!vaultKey) return { ok: false };
    resetAutoLock();
    const entry = vaultData?.entries?.find(e => e.id === id);
    if (!entry) return { ok: false };
    return { ok: true, password: entry.password, username: entry.username };
  });

  // Save / update entry
  ipcMain.handle('vault:saveEntry', (event, entry) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    if (!vaultKey) return { ok: false, error: 'Vault uzamknutý' };
    resetAutoLock();
    const entries = vaultData.entries;
    const idx = entries.findIndex(e => e.id === entry.id);
    const now = Date.now();
    if (idx >= 0) {
      entries[idx] = { ...entries[idx], ...entry, updatedAt: now };
    } else {
      entries.push({ ...entry, id: entry.id || crypto.randomUUID(), createdAt: now, updatedAt: now });
    }
    saveVaultToDisk();
    return { ok: true };
  });

  // Delete entry
  ipcMain.handle('vault:deleteEntry', (event, { id }) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    if (!vaultKey) return { ok: false };
    vaultData.entries = vaultData.entries.filter(e => e.id !== id);
    saveVaultToDisk();
    return { ok: true };
  });

  // Generate password
  ipcMain.handle('vault:generatePassword', (event, { length = 20 } = {}) => {
    if (!isTrustedSender(event)) return { ok: false };
    return { password: generatePassword(length) };
  });

  // TOTP
  ipcMain.handle('vault:setupTOTP', (event, { id, totpSecret }) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    if (!vaultKey) return { ok: false };
    const entry = vaultData?.entries?.find(e => e.id === id);
    if (!entry) return { ok: false };
    entry.totpSecret = totpSecret;
    entry.updatedAt  = Date.now();
    saveVaultToDisk();
    return { ok: true };
  });

  ipcMain.handle('vault:generateTOTPSecret', (event) => {
    if (!isTrustedSender(event)) return { ok: false };
    return { secret: generateTOTPSecret() };
  });

  ipcMain.handle('vault:getTOTPCode', (event, { id }) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    if (!vaultKey) return { ok: false };
    const entry = vaultData?.entries?.find(e => e.id === id);
    if (!entry?.totpSecret) return { ok: false, error: 'Žiadny TOTP secret' };
    return { ok: true, ...totpGenerate(entry.totpSecret) };
  });

  ipcMain.handle('vault:verifyTOTP', (event, { id, token }) => {
    if (!isTrustedSender(event)) return { ok: false };
    if (!vaultKey) return { ok: false };
    const entry = vaultData?.entries?.find(e => e.id === id);
    if (!entry?.totpSecret) return { ok: false };
    return { ok: true, valid: totpVerify(token, entry.totpSecret) };
  });

  // Change master password
  ipcMain.handle('vault:changeMaster', async (event, { currentPassword, newPassword }) => {
    if (!isTrustedSender(event)) return { ok: false, error: 'Unauthorized' };
    if (!vaultKey) return { ok: false, error: 'Vault uzamknutý' };
    // Verify current password against .meta salt
    try {
      const metaPath = vaultPath() + '.meta';
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      const salt = Buffer.from(meta.salt, 'base64');
      const checkKey = await deriveKey(currentPassword, salt);
      await loadVaultFromDisk(checkKey); // throws if wrong key
    } catch { return { ok: false, error: 'Nesprávne aktuálne heslo' }; }

    const newSalt   = crypto.randomBytes(32);
    const newKey    = await deriveKey(newPassword, newSalt);
    const p         = vaultPath();
    const mp        = p + '.meta';
    const pNew      = p + '.new';
    const mpNew     = mp + '.new';
    const pBak      = p + '.bak';
    const mpBak     = mp + '.bak';

    // Phase 1: write new content to .new files (crash here → old vault intact)
    try {
      const json = JSON.stringify({ ...vaultData, salt: newSalt.toString('base64') });
      const { iv, enc, tag } = aesEncrypt(newKey, json);
      fs.writeFileSync(pNew,  JSON.stringify({ v: 1, iv: iv.toString('base64'), enc: enc.toString('base64'), tag: tag.toString('base64') }), { mode: 0o600 });
      fs.writeFileSync(mpNew, JSON.stringify({ salt: newSalt.toString('base64'), v: 1 }), { mode: 0o600 });
    } catch (e) {
      try { fs.unlinkSync(pNew);  } catch {}
      try { fs.unlinkSync(mpNew); } catch {}
      return { ok: false, error: 'Zápis nového vaultu zlyhal: ' + e.message };
    }

    // Phase 2: backup originals, then swap .new → live (crash here → recoverIfNeeded() handles it on next start)
    try {
      if (fs.existsSync(p))  fs.copyFileSync(p,  pBak);
      if (fs.existsSync(mp)) fs.copyFileSync(mp, mpBak);
      fs.renameSync(pNew,  p);
      fs.renameSync(mpNew, mp);
      try { fs.chmodSync(p, 0o600); fs.chmodSync(mp, 0o600); } catch {}
      // Both renames succeeded — remove backups
      try { fs.unlinkSync(pBak);  } catch {}
      try { fs.unlinkSync(mpBak); } catch {}
    } catch (e) {
      // Something failed mid-swap; .new files stay for recoverIfNeeded() on next start
      return { ok: false, error: 'Atomický zápis zlyhal: ' + e.message };
    }

    vaultKey  = newKey;
    vaultData = { ...vaultData, salt: newSalt.toString('base64') };
    storeKeySecurely(newKey);
    return { ok: true };
  });

  console.log('✅ NovaOS Password Manager: IPC handlers registered');
}
// Note: autofill:fill is handled exclusively in main.cjs (needs access to views Map)

// ── Direct vault lookups for main process use (no IPC, vault must be unlocked) ─

// Exact hostname match only — no subdomain widening
function getEntriesForDomain(domain) {
  if (!vaultKey || !vaultData || !domain) return [];
  return (vaultData.entries || [])
    .filter(e => e.domain === domain)
    .map(e => ({ id: e.id, username: e.username, domain: e.domain }));
}

// Returns the password for a known entry — only called from main.cjs after user confirmation
function getPasswordById(id) {
  if (!vaultKey || !vaultData || !id) return null;
  const entry = (vaultData.entries || []).find(e => e.id === id);
  return entry ? { username: entry.username, password: entry.password } : null;
}

// Save an entry directly without going through IPC (called by confirmSavePrompt in main.cjs)
function saveEntryDirect(entry) {
  if (!vaultKey || !vaultData) return { ok: false, error: 'Vault uzamknutý' };
  const entries = vaultData.entries;
  const idx = entries.findIndex(e => e.id === entry.id);
  const now = Date.now();
  if (idx >= 0) {
    entries[idx] = { ...entries[idx], ...entry, updatedAt: now };
  } else {
    entries.push({ ...entry, id: entry.id || crypto.randomUUID(), createdAt: now, updatedAt: now });
  }
  saveVaultToDisk();
  resetAutoLock();
  return { ok: true };
}

function isUnlocked() { return !!vaultKey; }

// ── Setup ─────────────────────────────────────────────────────────────────────
function setup(win) {
  mainWindow = win;

  recoverIfNeeded(); // complete interrupted master-password change, if any

  powerMonitor.on('suspend', lock);
  powerMonitor.on('lock-screen', lock);

  setupIPC();
  console.log('✅ NovaOS Password Manager initialized');
}

module.exports = { setup, getEntriesForDomain, getPasswordById, saveEntryDirect, isUnlocked };
