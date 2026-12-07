// NovaOS AutoFill Preload — detects login forms, fills credentials, prompts to save
// Runs in every BrowserView page (isolated world), communicates via ipcRenderer

const { ipcRenderer } = require('electron');

function getDomain() {
  try { return new URL(location.href).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// ── Auto-fill on page focus ───────────────────────────────────────────────────
let filledThisPage = false;

async function tryAutoFill() {
  if (filledThisPage) return;
  const passwordFields = document.querySelectorAll('input[type="password"]');
  if (!passwordFields.length) return;

  const domain = getDomain();
  const result = await ipcRenderer.invoke('vault:getForDomain', { domain });
  if (!result.ok || !result.entries.length) return;

  // Always route through React UI — never fetch password directly in page context
  ipcRenderer.send('autofill:pickAccount', {
    domain,
    entries: result.entries.map(e => ({ id: e.id, username: e.username, domain: e.domain })),
    singleMatch: result.entries.length === 1,
  });
}

function fillForm(username, password) {
  const userField = document.querySelector(
    'input[type="email"], input[type="text"][name*="user"], input[type="text"][name*="email"], input[type="text"][name*="login"], input[autocomplete="username"], input[autocomplete="email"]'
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

// Listen for fill command from React UI (after user picks account)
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
      'input[type="email"], input[type="text"][name*="user"], input[type="text"][name*="email"], input[type="text"][name*="login"], input[autocomplete="username"], input[autocomplete="email"]'
    );

    const domain = getDomain();
    const username = userField?.value || '';
    const password = passField.value;

    if (username && password) {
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

// Also detect button clicks that submit forms (SPA forms)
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
  // Try auto-fill when password field is focused
  document.addEventListener('focusin', (e) => {
    if (e.target.type === 'password') tryAutoFill();
  }, true);

  // Attach submit listeners to existing forms
  document.querySelectorAll('form').forEach(detectFormSubmit);
  detectSubmitButton();

  // Watch for dynamically added forms (SPA)
  new MutationObserver(muts => {
    for (const m of muts) {
      m.addedNodes.forEach(n => {
        if (n.nodeType !== 1) return;
        if (n.tagName === 'FORM') detectFormSubmit(n);
        n.querySelectorAll?.('form').forEach(detectFormSubmit);
        // Reset savePromptSent on new page navigation in SPA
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
