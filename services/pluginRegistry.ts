import { InstalledPlugin, PluginManifest, PluginPermission } from '../types';

const STORAGE_KEY = 'nova_plugins_v1';

class PluginRegistry {
  private plugins: Map<string, InstalledPlugin> = new Map();

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const plugins: InstalledPlugin[] = JSON.parse(saved);
        plugins.forEach(p => this.plugins.set(p.manifest.id, p));
      }
    } catch {}
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...this.plugins.values()]));
    } catch {}
  }

  install(manifest: PluginManifest, path: string): InstalledPlugin {
    const plugin: InstalledPlugin = {
      manifest,
      enabled: true,
      installedAt: Date.now(),
      path,
    };
    this.plugins.set(manifest.id, plugin);
    this.save();
    return plugin;
  }

  uninstall(pluginId: string): void {
    this.plugins.delete(pluginId);
    this.save();
  }

  enable(pluginId: string): void {
    const p = this.plugins.get(pluginId);
    if (p) { p.enabled = true; this.save(); }
  }

  disable(pluginId: string): void {
    const p = this.plugins.get(pluginId);
    if (p) { p.enabled = false; this.save(); }
  }

  getAll(): InstalledPlugin[] {
    return [...this.plugins.values()];
  }

  getEnabled(): InstalledPlugin[] {
    return this.getAll().filter(p => p.enabled);
  }

  get(pluginId: string): InstalledPlugin | undefined {
    return this.plugins.get(pluginId);
  }

  hasPermission(pluginId: string, permission: PluginPermission): boolean {
    const p = this.plugins.get(pluginId);
    return p?.manifest.permissions.includes(permission) ?? false;
  }
}

export const pluginRegistry = new PluginRegistry();
