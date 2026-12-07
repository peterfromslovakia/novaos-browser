import React, { useEffect } from "react";

type LoadFailPayload = {
  url: string;
  errorCode: number;
  errorDescription: string;
};

type Props = {
  tabId: string;
  url: string;
  isActive: boolean;
  onTitleChange: (title: string) => void;
  onUrlChange: (url: string) => void;
  onLoadingChange: (loading: boolean) => void;
  onLoadFail: (payload: LoadFailPayload) => void;
};

// typings pre window.novaTabs
declare global {
  interface Window {
    novaTabs?: {
      ensure: (tabId: string) => Promise<any>;
      destroy: (tabId: string) => Promise<any>;
      setActive: (tabId: string) => Promise<any>;
      navigate: (tabId: string, url: string) => Promise<any>;
      back: (tabId: string) => Promise<any>;
      forward: (tabId: string) => Promise<any>;
      reload: (tabId: string) => Promise<any>;
      onEvent: (handler: (payload: any) => void) => () => void;
    };
  }
}

const WebViewTab: React.FC<Props> = ({
  tabId,
  url,
  isActive,
  onTitleChange,
  onUrlChange,
  onLoadingChange,
  onLoadFail,
}) => {
  // vytvor tab na strane main procesu
  useEffect(() => {
    if (!window.novaTabs) return;
    window.novaTabs.ensure(tabId);

    // cleanup: nenič tab automaticky, lebo App.tsx spravuje tabs state
    // (keď budeš mať closeTab, zavoláš destroy tam)
  }, [tabId]);

  // aktívny tab pripoj do okna
  useEffect(() => {
    if (!window.novaTabs) return;
    if (isActive) {
      window.novaTabs.setActive(tabId);
    }
  }, [tabId, isActive]);

  // navigácia
  useEffect(() => {
    if (!window.novaTabs) return;
    if (!url || url === "nova://home") return;

    // BrowserView je “real browsing surface” -> Google pôjde
    onLoadingChange(true);
    window.novaTabs.navigate(tabId, url);
  }, [tabId, url, onLoadingChange]);

  // eventy z main procesu
  useEffect(() => {
    if (!window.novaTabs) return;

    const off = window.novaTabs.onEvent((evt) => {
      if (!evt || evt.tabId !== tabId) return;

      if (evt.type === "loading") {
        onLoadingChange(!!evt.payload?.loading);
      }

      if (evt.type === "title") {
        const t = String(evt.payload?.title || "");
        if (t) onTitleChange(t);
      }

      if (evt.type === "url") {
        const u = String(evt.payload?.url || "");
        if (u) onUrlChange(u);
      }

      if (evt.type === "fail") {
        onLoadingChange(false);
        onLoadFail({
          url: String(evt.payload?.url || url),
          errorCode: Number(evt.payload?.errorCode ?? -1),
          errorDescription: String(evt.payload?.errorDescription ?? "UNKNOWN_FAIL"),
        });
      }
    });

    return () => off?.();
  }, [tabId, onLoadingChange, onTitleChange, onUrlChange, onLoadFail, url]);

  // BrowserView sa renderuje mimo DOM, takže tu stačí placeholder div
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: isActive ? "block" : "none",
        background: "transparent",
      }}
    />
  );
};

export default WebViewTab;
