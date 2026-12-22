import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SettingsStore, sanitizeSettings } from '../../src/ui/Settings';

class MemStorage {
  data = new Map<string, string>();
  getItem(k: string): string | null {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.data.set(k, v);
  }
}

describe('settings', () => {
  it('uses defaults when nothing is stored or the data is corrupted', () => {
    expect(new SettingsStore(new MemStorage()).value).toEqual(DEFAULT_SETTINGS);
    const bad = new MemStorage();
    bad.setItem('anomaly-game.settings', '{not json');
    expect(new SettingsStore(bad).value).toEqual(DEFAULT_SETTINGS);
    expect(new SettingsStore(null).value).toEqual(DEFAULT_SETTINGS);
  });

  it('clamps out-of-range and wrong-typed values', () => {
    const s = sanitizeSettings({ masterVolume: 5, musicVolume: -1, sfxVolume: 'loud', mouseSensitivity: 99, graphicsQuality: 'ultra', renderScale: 0.1 });
    expect(s).toEqual({ ...DEFAULT_SETTINGS, masterVolume: 1, musicVolume: 0, mouseSensitivity: 3, renderScale: 0.5 });
  });

  it('saves changes, reloads them and notifies listeners', () => {
    const storage = new MemStorage();
    const store = new SettingsStore(storage);
    let notified = 0;
    store.onChange(() => notified++);
    store.update({ masterVolume: 0.2, graphicsQuality: 'low' });
    expect(notified).toBe(1);
    const again = new SettingsStore(storage);
    expect(again.value.masterVolume).toBe(0.2);
    expect(again.value.graphicsQuality).toBe('low');
  });

  it('keeps working when storage throws', () => {
    const store = new SettingsStore({ getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); } });
    expect(() => store.update({ masterVolume: 0.3 })).not.toThrow();
    expect(store.value.masterVolume).toBe(0.3);
  });

  it('keeps the designed brightness by default, limits it and saves it', () => {
    expect(DEFAULT_SETTINGS.brightness).toBe(0);
    expect(sanitizeSettings({ brightness: -2 }).brightness).toBe(0);
    expect(sanitizeSettings({ brightness: 50 }).brightness).toBe(1);
    const storage = new MemStorage();
    new SettingsStore(storage).update({ brightness: 0.4 });
    expect(new SettingsStore(storage).value.brightness).toBe(0.4);
  });

  it('reset restores defaults', () => {
    const store = new SettingsStore(new MemStorage());
    store.update({ sfxVolume: 0 });
    store.reset();
    expect(store.value).toEqual(DEFAULT_SETTINGS);
  });

  it('only accepts known character ids', () => {
    expect(sanitizeSettings({ character: 'stranger' }).character).toBe('stranger');
    expect(sanitizeSettings({ character: 'nope' }).character).toBe(DEFAULT_SETTINGS.character);
    expect(sanitizeSettings({ character: 5 }).character).toBe(DEFAULT_SETTINGS.character);
  });
});
