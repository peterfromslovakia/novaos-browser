// NovaOS Claude Plugin v1.0
// Runs in sandboxed context, communicates via postMessage

const claude = {
  async summarize() {
    const content = await nova.getPageContent();
    return nova.askClaude(`Zhrň tento obsah stručne: ${content.text.slice(0, 2000)}`);
  },

  async translate(lang = 'slovenčina') {
    const selected = await nova.getSelectedText();
    if (!selected) return 'Najprv selektuj text na preloženie.';
    return nova.askClaude(`Prelož do ${lang}: ${selected}`);
  },

  async explain() {
    const selected = await nova.getSelectedText();
    if (!selected) return 'Selektuj text na vysvetlenie.';
    return nova.askClaude(`Vysvetli jednoducho: ${selected}`);
  }
};

// Listen for text selection
nova.on('textSelect', async (text) => {
  if (text.length > 10) {
    nova.showQuickAction({
      label: 'Vysvetli s Claude',
      action: () => claude.explain()
    });
  }
});
