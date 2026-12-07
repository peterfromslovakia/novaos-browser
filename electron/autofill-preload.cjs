// NovaOS AutoFill Preload — detects login forms, signals main process for fill
// Security model:
//   - This preload NEVER calls vault IPC directly
//   - It only sends a narrow 'autofill:request' signal with the hostname
//   - Main process validates origin, looks up vault, forwards to React UI
//   - Credentials are only filled after explicit user confirmation in React UI

const { ipcRenderer } = require('electron');

function getDomain() {
  try { return new URL(location.href).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// ── Auto-fill on page focus ───────────────────────────────────────────────────
let filledThisPage = false;

function tryAutoFill() {
  if (filledThisPage) return;
  const passwordFields = document.querySelectorAll('input[type="password"]');
  if (!passwordFields.length) return;

  const domain = getDomain();
  if (!domain) return;

  // Narrow signal only — no vault access from this context
  ipcRenderer.send('autofill:request', { domain });
}

function fillForm(username, password) {
  const userField = document.querySelector(
    'input[type="email"], input[type="text"][name*="user"], input[type="text"][name*="email"], ' +
    'input[type="text"][name*="login"], input[autocomplete="username"], input[autocomplete="email"]'
  );
  const passField = document.querySelector('input[type="password"]');

  if (userField && username) {
    userField.focus();
    userField.value = username;
    userField.dispatchEvent(new Event('input', { bubbles: true }));
    userField.dispatchEvent(new Event('change', { bubbles: true }));
  }
  if (passField && password) {
    passField.focus();
    passField.value = password;
    passField.dispatchEvent(new Event('input', { bubbles: true }));
    passField.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

// Listen for fill command forwarded from main process (after user confirmation in React UI)
ipcRenderer.on('autofill:fill', (_e, { username, password }) => {
  fillForm(username, password);
  filledThisPage = true;
});

// ── Auto-save on form submit ──────────────────────────────────────────────────
let savePromptSent = false;

function detectFormSubmit(form) {
  form.addEventListener('submit', () => {
    if (savePromptSent) return;
    const passField = form.querySelector('input[type="password"]');
    if (!passField?.value) return;

    const userField = form.querySelector(
      'input[type="email"], input[type="text"][name*="user"], input[type="text"][name*="email"], ' +
      'input[type="text"][name*="login"], input[autocomplete="username"], input[autocomplete="email"]'
    );

    const domain = getDomain();
    const username = userField?.value || '';
    const password = passField.value;

    if (domain && username && password) {
      savePromptSent = true;
      ipcRenderer.send('autofill:savePrompt', {
        domain,
        url: location.href,
        username,
        password,
        title: document.title,
      });
    }
  }, { once: false });
}

function detectSubmitButton() {
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button[type="submit"], input[type="submit"], [role="button"]');
    if (!btn) return;
    const form = btn.closest('form');
    if (form) {
      const passField = form.querySelector('input[type="password"]');
      if (passField?.value && !savePromptSent) {
        const userField = form.querySelector('input[type="email"], input[type="text"]');
        const domain = getDomain();
        if (!domain) return;
        savePromptSent = true;
        ipcRenderer.send('autofill:savePrompt', {
          domain, url: location.href,
          username: userField?.value || '',
          password: passField.value,
          title: document.title,
        });
      }
    }
  }, true);
}

// ── Init ──────────────────────────────────────────────────────────────────────
function init() {
  document.addEventListener('focusin', (e) => {
    if (e.target.type === 'password') tryAutoFill();
  }, true);

  document.querySelectorAll('form').forEach(detectFormSubmit);
  detectSubmitButton();

  new MutationObserver(muts => {
    for (const m of muts) {
      m.addedNodes.forEach(n => {
        if (n.nodeType !== 1) return;
        if (n.tagName === 'FORM') detectFormSubmit(n);
        n.querySelectorAll?.('form').forEach(detectFormSubmit);
        if (n.tagName === 'BODY') { savePromptSent = false; filledThisPage = false; }
      });
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
