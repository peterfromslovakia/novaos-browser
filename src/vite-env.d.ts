/// <reference types="vite/client" />

declare global {
  namespace Electron {
    interface WebviewTag extends HTMLElement {
      loadURL: (url: string) => void;
      goBack: () => void;
      goForward: () => void;
      reload: () => void;
      canGoBack: () => boolean;
      canGoForward: () => boolean;
      getURL: () => string;
      executeJavaScript: (code: string, userGesture?: boolean) => Promise<any>;

      addEventListener: (event: string, listener: any) => void;
      removeEventListener: (event: string, listener: any) => void;
    }
  }

  // Window.nova is fully declared in services/ipcBridge.ts

  namespace JSX {
    interface IntrinsicElements {
      webview: any;
    }
  }
}

export {};
