
export interface Tab {
  id: string;
  title: string;
  url: string;
  isLoading: boolean;
  favicon?: string;
  isPinned?: boolean;
  isMuted?: boolean;
  isIncognito?: boolean;
  icon?: string;
  groupId?: string;
  content?: string;
}

export interface BookmarkItem {
  id: string;
  type: 'bookmark' | 'folder';
  title: string;
  url?: string;
  children?: BookmarkItem[];
  createdAt?: number;
  icon?: string;
}

export interface Bookmark {
  id: string;
  type: 'bookmark';
  title: string;
  url: string;
  icon?: string;
  createdAt?: number;
}

export interface BookmarkFolder {
  id: string;
  type: 'folder';
  title: string;
  children: BookmarkItem[];
}

export interface VaultEntry {
  id: string;
  site: string;
  username: string;
  password: string;
}

export interface ReadingListItem {
  id: string;
  title: string;
  url: string;
  summary?: string;
  timestamp: number;
}

export interface TabGroup {
  id: string;
  title: string;
  color: string;
}

export interface PrivacySettings {
  adBlockEnabled: boolean;
  trackerBlockEnabled: boolean;
  cookieBlockEnabled: boolean;
  globalShieldsUp: boolean;
  httpsOnly?: boolean;
  fingerprintBlock?: boolean;
}

export interface SiteSecurityStats {
  adsBlocked: number;
  trackersBlocked: number;
  cookiesBlocked: number;
  threatsDetected: number;
  blockedList: string[];
}

export interface AIChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  isStreaming?: boolean;
}

// ═══ Plugin System Types ═══

export type PluginPermission =
  | 'readPage'
  | 'navigate'
  | 'openTab'
  | 'clipboard'
  | 'storage'
  | 'notifications';

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  permissions: PluginPermission[];
  entrypoint: string;
  icon?: string;
  ui?: {
    sidebar?: string;
    toolbar?: string;
    contextMenu?: boolean;
  };
  hooks?: {
    onNavigate?: boolean;
    onPageLoad?: boolean;
    onTextSelect?: boolean;
  };
}

export interface InstalledPlugin {
  manifest: PluginManifest;
  enabled: boolean;
  installedAt: number;
  path: string;
}

export interface PluginMessage {
  type: 'navigate' | 'openTab' | 'getPageContent' | 'storage.get' | 'storage.set' | 'notify';
  payload?: Record<string, unknown>;
  requestId: string;
}

// ═══ Agent Types ═══

export type AgentRole = 'page-analyst' | 'research' | 'privacy' | 'autocomplete' | 'orchestrator';

export interface AgentState {
  isRunning: boolean;
  currentTask: string | null;
  lastResult: string | null;
}
