import type { RoomClient } from '../multiplayer/RoomClient';
import type { Settings, SettingsStore } from './Settings';
import { SETTING_LIMITS } from './Settings';
import { CHARACTERS } from '../player/CharacterCatalog';

export type Screen = 'main' | 'play' | 'multiplayer' | 'settings' | 'credits' | 'pause' | 'none';

export interface MenuActions {
  /** Start a new singleplayer game (called from a click, so the mouse can be captured). */
  startGame(): void;
  resumeGame(): void;
  /** Join the running multiplayer game (called from a click so the mouse can be captured). */
  enterMultiplayer(): void;
  quitToMenu(): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

/**
 * MenuSystem — DOM menus: main menu, play menu, multiplayer lobby (placeholder),
 * settings, credits and the pause menu. It owns no game logic; it calls MenuActions.
 */
export class MenuSystem {
  private readonly layer = el('div', 'menu-layer');
  private readonly settings: SettingsStore;
  private readonly actions: MenuActions;
  private readonly rooms: RoomClient | null;
  private draftName = '';
  private draftCode = '';
  private current: Screen = 'none';
  /** Where "Back" in the settings screen returns to. */
  private settingsReturn: Screen = 'main';

  constructor(parent: HTMLElement, settings: SettingsStore, actions: MenuActions, rooms: RoomClient | null = null) {
    this.settings = settings;
    this.actions = actions;
    this.rooms = rooms;
    if (rooms) {
      rooms.onChange = () => {
        if (this.current === 'multiplayer') this.show('multiplayer');
      };
    }
    parent.appendChild(this.layer);
    this.layer.style.display = 'none';
  }

  get screen(): Screen {
    return this.current;
  }

  get isOpen(): boolean {
    return this.current !== 'none';
  }

  show(screen: Screen): void {
    this.current = screen;
    this.layer.textContent = '';
    if (screen === 'none') {
      this.layer.style.display = 'none';
      return;
    }
    this.layer.style.display = 'flex';
    const panel = el('div', 'menu-panel');
    panel.dataset.screen = screen;
    switch (screen) {
      case 'main':
        this.buildMain(panel);
        break;
      case 'play':
        this.buildPlay(panel);
        break;
      case 'multiplayer':
        this.buildMultiplayer(panel);
        break;
      case 'settings':
        this.buildSettings(panel);
        break;
      case 'credits':
        this.buildCredits(panel);
        break;
      case 'pause':
        this.buildPause(panel);
        break;
    }
    this.layer.appendChild(panel);
    panel.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true });
  }

  dispose(): void {
    this.layer.remove();
  }

  private button(label: string, onClick: () => void, className = ''): HTMLButtonElement {
    const b = el('button', `menu-button ${className}`.trim(), label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  private title(panel: HTMLElement, text: string): void {
    panel.appendChild(el('h2', 'menu-title', text));
  }

  private back(panel: HTMLElement, to: Screen): void {
    panel.appendChild(this.button('Back', () => this.show(to), 'secondary'));
  }

  private buildMain(panel: HTMLElement): void {
    const logo = el('div', 'menu-logo');
    logo.append(el('div', 'logo-main', 'ANOMALY'), el('div', 'logo-sub', 'Abandoned Station'));
    panel.append(
      logo,
      this.button('Play', () => this.show('play')),
      this.button('Multiplayer', () => this.show('multiplayer')),
      this.button('Settings', () => {
        this.settingsReturn = 'main';
        this.show('settings');
      }),
      this.button('Credits', () => this.show('credits')),
    );
    panel.appendChild(el('div', 'menu-note', 'Logo is a text placeholder.'));
  }

  private buildPlay(panel: HTMLElement): void {
    this.title(panel, 'Play');
    panel.appendChild(el('div', 'menu-label', 'Mode'));
    panel.appendChild(this.button('Singleplayer', () => {}, 'selected'));
    panel.appendChild(el('div', 'menu-label', 'Map'));
    panel.appendChild(this.button('MAP_001 — Abandoned Station', () => {}, 'selected'));
    panel.appendChild(el('div', 'menu-note', 'Only one map exists at the moment.'));
    this.characterSelect(panel);
    panel.appendChild(this.button('Start Game', () => this.actions.startGame(), 'primary'));
    this.back(panel, 'main');
  }

  /** Character picker (shared by the Play and Multiplayer screens). The choice is stored in the settings. */
  private characterSelect(panel: HTMLElement): void {
    panel.appendChild(el('div', 'menu-label', 'Character'));
    const select = el('select', 'menu-select');
    for (const c of CHARACTERS) {
      const o = el('option', '', c.name);
      o.value = c.id;
      o.selected = this.settings.value.character === c.id;
      select.appendChild(o);
    }
    select.addEventListener('change', () => this.settings.update({ character: select.value }));
    panel.appendChild(select);
  }

  private buildMultiplayer(panel: HTMLElement): void {
    this.title(panel, 'Multiplayer');
    const rooms = this.rooms;
    if (!rooms) {
      panel.appendChild(el('div', 'menu-status offline', 'Connection: not available'));
      panel.appendChild(el('div', 'menu-note', 'Online play is not available in this build.'));
      this.back(panel, 'main');
      return;
    }
    const st = rooms.state;
    if (st.stage === 'inRoom') {
      this.buildRoom(panel, rooms);
      return;
    }
    const busy = st.stage === 'joining';
    if (st.error) panel.appendChild(el('div', 'menu-status offline', st.error));
    panel.appendChild(el('div', 'menu-label', 'Your name'));
    const name = el('input', 'menu-input');
    name.type = 'text';
    name.maxLength = 16;
    name.placeholder = 'Guest';
    name.value = this.draftName;
    name.addEventListener('input', () => (this.draftName = name.value));
    panel.appendChild(name);
    this.characterSelect(panel);
    const create = this.button(busy ? 'Please wait...' : 'Create Room', () => void rooms.createRoom(this.draftName.trim() || 'Guest', this.settings.value.character));
    create.disabled = busy;
    panel.appendChild(create);
    panel.appendChild(el('div', 'menu-label', 'Room code'));
    const code = el('input', 'menu-input');
    code.type = 'text';
    code.maxLength = 8;
    code.placeholder = 'ABCD';
    code.value = this.draftCode;
    code.addEventListener('input', () => (this.draftCode = code.value));
    panel.appendChild(code);
    const join = this.button('Join Room', () => void rooms.joinRoom(this.draftCode, this.draftName.trim() || 'Guest', this.settings.value.character));
    join.disabled = busy;
    panel.appendChild(join);
    this.back(panel, 'main');
  }

  private buildRoom(panel: HTMLElement, rooms: RoomClient): void {
    const st = rooms.state;
    const label: Record<string, string> = {
      connected: 'Connection: connected',
      connecting: 'Connection: connecting...',
      reconnecting: 'Connection: reconnecting...',
      disconnected: 'Connection: disconnected',
    };
    panel.appendChild(el('div', st.connection === 'connected' ? 'menu-status online' : 'menu-status offline', label[st.connection] ?? ''));
    if (st.error) panel.appendChild(el('div', 'menu-status offline', st.error));
    panel.appendChild(el('div', 'menu-label', 'Room code'));
    panel.appendChild(el('div', 'room-code', st.roomCode ?? ''));
    panel.appendChild(el('div', 'menu-label', `Players (${st.players.length}/4)`));
    const list = el('div', 'player-list');
    for (const p of st.players) {
      const row = el('div', p.id === st.playerId ? 'player-row me' : 'player-row');
      const tags = [p.host ? 'host' : '', p.id === st.playerId ? 'you' : '', p.connected ? '' : 'disconnected'].filter(Boolean);
      row.append(el('span', '', p.name + (tags.length ? ` (${tags.join(', ')})` : '')), el('span', p.ready ? 'ready-yes' : 'ready-no', p.ready ? 'Ready' : 'Not ready'));
      list.appendChild(row);
    }
    panel.appendChild(list);
    if (st.phase === 'lobby') {
      const me = st.players.find((p) => p.id === st.playerId);
      const connected = st.connection === 'connected';
      const ready = this.button(me?.ready ? 'Not ready' : 'Ready', () => rooms.setReady(!me?.ready), me?.ready ? 'selected' : '');
      ready.disabled = !connected || !me;
      panel.appendChild(ready);
      const start = this.button('Start Game', () => rooms.start(), 'primary');
      start.disabled = !connected || !rooms.canStart;
      panel.appendChild(start);
      panel.appendChild(
        el('div', 'menu-note', rooms.isHost ? 'You are the host. Start needs 2-4 players, all ready.' : 'Waiting for the host to start.'),
      );
    } else if (st.phase === 'playing') {
      panel.appendChild(el('div', 'menu-status online', 'The game has started.'));
      panel.appendChild(this.button('Enter Game', () => this.actions.enterMultiplayer(), 'primary'));
    } else {
      panel.appendChild(el('div', 'menu-note', 'The game is over.'));
    }
    panel.appendChild(this.button('Leave Room', () => rooms.leave(), 'secondary'));
    this.back(panel, 'main');
  }

  private buildCredits(panel: HTMLElement): void {
    this.title(panel, 'Credits');
    panel.append(
      el('div', 'menu-note', 'Anomaly Game — prototype.'),
      el('div', 'menu-note', 'Built with Three.js and Rapier. All models, textures and sounds are generated in code (placeholders).'),
    );
    this.back(panel, 'main');
  }

  private buildPause(panel: HTMLElement): void {
    this.title(panel, 'Paused');
    panel.append(
      this.button('Resume', () => this.actions.resumeGame(), 'primary'),
      this.button('Settings', () => {
        this.settingsReturn = 'pause';
        this.show('settings');
      }),
      this.button('Quit to Main Menu', () => this.actions.quitToMenu(), 'secondary'),
    );
  }

  private buildSettings(panel: HTMLElement): void {
    this.title(panel, 'Settings');
    const s = this.settings.value;
    const volume = SETTING_LIMITS.volume;
    this.slider(panel, 'Master Volume', s.masterVolume, volume.min, volume.max, 0.05, (v) => this.settings.update({ masterVolume: v }), pct);
    this.slider(panel, 'Music Volume (no music yet)', s.musicVolume, volume.min, volume.max, 0.05, (v) => this.settings.update({ musicVolume: v }), pct);
    this.slider(panel, 'Sound Effects Volume', s.sfxVolume, volume.min, volume.max, 0.05, (v) => this.settings.update({ sfxVolume: v }), pct);
    const sens = SETTING_LIMITS.mouseSensitivity;
    this.slider(panel, 'Mouse Sensitivity', s.mouseSensitivity, sens.min, sens.max, 0.05, (v) => this.settings.update({ mouseSensitivity: v }), (v) => `${v.toFixed(2)}x`);
    const scale = SETTING_LIMITS.renderScale;
    this.slider(panel, 'Render Scale', s.renderScale, scale.min, scale.max, 0.05, (v) => this.settings.update({ renderScale: v }), pct);

    const row = el('label', 'menu-row');
    row.appendChild(el('span', '', 'Graphics Quality'));
    const select = el('select', 'menu-select');
    for (const q of ['low', 'medium', 'high'] as const) {
      const o = el('option', '', q[0].toUpperCase() + q.slice(1));
      o.value = q;
      o.selected = s.graphicsQuality === q;
      select.appendChild(o);
    }
    select.addEventListener('change', () => this.settings.update({ graphicsQuality: select.value as Settings['graphicsQuality'] }));
    row.appendChild(select);
    panel.appendChild(row);
    panel.appendChild(el('div', 'menu-note', 'Quality limits the pixel ratio (1 / 1.5 / 2). Render Scale multiplies it.'));

    panel.appendChild(
      this.button('Reset to defaults', () => {
        this.settings.reset();
        this.show('settings');
      }, 'secondary'),
    );
    this.back(panel, this.settingsReturn);
  }

  private slider(
    panel: HTMLElement,
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    onInput: (v: number) => void,
    format: (v: number) => string,
  ): void {
    const row = el('label', 'menu-row');
    row.appendChild(el('span', '', label));
    const input = el('input', 'menu-slider');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    const readout = el('span', 'menu-readout', format(value));
    input.addEventListener('input', () => {
      const v = Number(input.value);
      readout.textContent = format(v);
      onInput(v);
    });
    row.append(input, readout);
    panel.appendChild(row);
  }
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}
