// Type-safe wrapper around window.nova IPC bridge

declare global {
  interface Window {
    nova: {
      tabs: {
        create: (tabId: string, url?: string) => Promise<{ ok: boolean }>;
        activate: (tabId: string) => Promise<{ ok: boolean; url: string; canGoBack: boolean; canGoForward: boolean }>;
        close: (tabId: string) => Promise<{ ok: boolean }>;
        navigate: (tabId: string, url: string) => Promise<{ ok: boolean }>;
        back: (tabId: string) => Promise<{ ok: boolean }>;
        forward: (tabId: string) => Promise<{ ok: boolean }>;
        reload: (tabId: string) => Promise<{ ok: boolean }>;
        onTitle: (cb: (data: { tabId: string; title: string }) => void) => void;
        onNav: (cb: (data: { tabId: string; url: string; canGoBack: boolean; canGoForward: boolean; isLoading: boolean }) => void) => void;
        onFail: (cb: (data: { tabId: string; url: string; errorCode: number; errorDescription: string }) => void) => void;
        offTitle: (cb: Function) => void;
        offNav: (cb: Function) => void;
      };
      layout: {
        setBounds: (bounds: { x: number; y: number; width: number; height: number }) => Promise<{ ok: boolean }>;
      };
      privacy: {
        getStats: () => Promise<{ blocked: number; allowed: number; byDomain: Record<string, number> }>;
        resetStats: () => Promise<{ ok: boolean }>;
        onStats: (cb: (data: { blocked: number; allowed: number; topBlocked: { domain: string; count: number }[] }) => void) => void;
        offStats: (cb: Function) => void;
      };
      app: {
        openExternal: (url: string) => Promise<{ ok: boolean }>;
        getVersion: () => Promise<string>;
      };
    };
  }
}

const isElectron = typeof window !== 'undefined' && (window as any).nova != null;

export const tabs = {
  create: (tabId: string, url?: string) =>
    isElectron ? window.nova.tabs.create(tabId, url) : Promise.resolve({ ok: true }),
  activate: (tabId: string) =>
    isElectron ? window.nova.tabs.activate(tabId) : Promise.resolve({ ok: true, url: '', canGoBack: false, canGoForward: false }),
  close: (tabId: string) =>
    isElectron ? window.nova.tabs.close(tabId) : Promise.resolve({ ok: true }),
  navigate: (tabId: string, url: string) =>
    isElectron ? window.nova.tabs.navigate(tabId, url) : Promise.resolve({ ok: true }),
  back: (tabId: string) =>
    isElectron ? window.nova.tabs.back(tabId) : Promise.resolve({ ok: true }),
  forward: (tabId: string) =>
    isElectron ? window.nova.tabs.forward(tabId) : Promise.resolve({ ok: true }),
  reload: (tabId: string) =>
    isElectron ? window.nova.tabs.reload(tabId) : Promise.resolve({ ok: true }),
  onTitle: (cb: (data: { tabId: string; title: string }) => void) =>
    isElectron && window.nova.tabs.onTitle(cb),
  onNav: (cb: (data: { tabId: string; url: string; canGoBack: boolean; canGoForward: boolean; isLoading: boolean }) => void) =>
    isElectron && window.nova.tabs.onNav(cb),
  offNav: (cb: Function) => isElectron && window.nova.tabs.offNav(cb),
  offTitle: (cb: Function) => isElectron && window.nova.tabs.offTitle(cb),
};

export const privacy = {
  getStats: () =>
    isElectron ? window.nova.privacy.getStats() : Promise.resolve({ blocked: 0, allowed: 0, byDomain: {} }),
  onStats: (cb: (data: { blocked: number; allowed: number; topBlocked: { domain: string; count: number }[] }) => void) =>
    isElectron && window.nova.privacy.onStats(cb),
};

export const layout = {
  setBounds: (bounds: { x: number; y: number; width: number; height: number }) =>
    isElectron ? window.nova.layout.setBounds(bounds) : Promise.resolve({ ok: true }),
};
