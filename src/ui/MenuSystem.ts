import type { RoomClient } from '../multiplayer/RoomClient';
import type { Settings, SettingsStore } from './Settings';
import { introPages } from './Intro';
import { ASSET_CREDITS, creditLine } from './AssetCredits';
import type { ReopenScreen } from './MapSelect';
import type { MapId } from '../multiplayer/messages/Messages';
import { SETTING_LIMITS } from './Settings';
import { LANGUAGES, sanitizeLanguage, t } from '../i18n/I18n';
import { CHARACTERS } from '../player/CharacterCatalog';
import { characterName } from '../i18n/labels';

export type Screen = 'main' | 'play' | 'multiplayer' | 'settings' | 'credits' | 'pause' | 'intro' | 'none';

export interface MenuActions {
  /** The map this page has loaded. */
  readonly map: MapId;
  /** Load another map and come back to `screen`. */
  selectMap(map: MapId, screen: ReopenScreen): void;
  /** Start a new singleplayer game (called from a click, so the mouse can be captured). */
  startGame(): void;
  resumeGame(): void;
  /** Join the running multiplayer game (called from a click so the mouse can be captured). */
  enterMultiplayer(): void;
  quitToMenu(): void;
  /** Play a sample scare (sound and overlay only) so the player can try the settings. */
  previewScare?(): void;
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
  private introPage = 0;
  /** What the intro leads to: back to the main menu (How to Play), a new game, or the running multiplayer game. */
  private introNext: 'close' | 'start' | 'enter' = 'close';

  constructor(parent: HTMLElement, settings: SettingsStore, actions: MenuActions, rooms: RoomClient | null = null) {
    this.settings = settings;
    this.actions = actions;
    this.rooms = rooms;
    if (rooms) {
      rooms.onChange = () => {
        // The room ended or was lost while the player was reading the intro on the way in.
        const gone = rooms.state.stage !== 'inRoom' || rooms.state.phase !== 'playing';
        if (this.current === 'intro' && this.introNext === 'enter' && gone) this.show('multiplayer');
        else if (this.current === 'multiplayer' || this.current === 'main') this.show(this.current);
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
      case 'intro':
        this.buildIntro(panel);
        break;
    }
    this.layer.appendChild(panel);
    // Not the other map's button: its focus outline would look like it is the chosen one.
    panel.querySelector<HTMLButtonElement>('button:not([disabled]):not([aria-pressed="false"])')?.focus({ preventScroll: true });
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
    panel.appendChild(this.button(t('menu.back'), () => this.show(to), 'secondary'));
  }

  private buildMain(panel: HTMLElement): void {
    const logo = el('div', 'menu-logo');
    logo.append(el('div', 'logo-main', 'ANOMALY'), el('div', 'logo-sub', t(this.actions.map === 'MAP_002' ? 'menu.logoSubHospital' : 'menu.logoSub')));
    panel.append(logo);
    this.roomStatus(panel);
    panel.append(
      this.button(t('menu.play'), () => this.show('play')),
      this.button(t('menu.multiplayer'), () => this.show('multiplayer')),
      this.button(t('menu.settings'), () => {
        this.settingsReturn = 'main';
        this.show('settings');
      }),
      this.button(t('menu.howToPlay'), () => this.openIntro('close')),
      this.button(t('menu.credits'), () => this.show('credits')),
    );
    panel.appendChild(el('div', 'menu-note', t('menu.logoNote')));
  }

  /**
   * Where the player stands with a room, on the main and Multiplayer screens. The game never joins
   * a room by itself: a room kept from before a reload is only offered ("Rejoin"), and a room the
   * player is in can always be left from here.
   */
  private roomStatus(panel: HTMLElement): void {
    const rooms = this.rooms;
    if (!rooms) return;
    const st = rooms.state;
    if (st.stage === 'inRoom') {
      panel.appendChild(el('div', 'menu-status online', t('mp.inRoom', { code: st.roomCode ?? '' })));
      panel.appendChild(this.button(t('mp.leave'), () => rooms.leave(), 'secondary'));
      return;
    }
    const stored = rooms.storedRoomCode();
    if (stored) {
      panel.appendChild(el('div', 'menu-note', t('mp.rejoinNote', { code: stored })));
      panel.appendChild(
        this.button(t('mp.rejoin', { code: stored }), () => {
          rooms.resume();
          this.show('multiplayer');
        }, 'primary'),
      );
      panel.appendChild(this.button(t('mp.forget'), () => rooms.forgetStoredSession(), 'secondary'));
    }
  }

  private buildPlay(panel: HTMLElement): void {
    this.title(panel, t('play.title'));
    panel.appendChild(el('div', 'menu-label', t('play.mode')));
    panel.appendChild(this.button(t('play.singleplayer'), () => {}, 'selected'));
    this.mapSelect(panel, 'play');
    this.characterSelect(panel);
    panel.appendChild(this.button(t('play.start'), () => this.openIntro('start'), 'primary'));
    this.back(panel, 'main');
  }

  /** Map picker (Play and Multiplayer screens). Locked while in a room: a reload would drop the connection. */
  private mapSelect(panel: HTMLElement, screen: ReopenScreen): void {
    panel.appendChild(el('div', 'menu-label', t('play.map')));
    const stage = this.rooms?.state.stage ?? 'none';
    for (const [map, key] of [['MAP_001', 'play.map001'], ['MAP_002', 'play.map002']] as const) {
      const current = map === this.actions.map;
      const b = this.button(current ? `\u2713 ${t(key)}` : t(key), () => {
        if (!current) this.actions.selectMap(map, screen);
      }, current ? 'selected' : '');
      b.setAttribute('aria-pressed', String(current));
      b.disabled = !current && stage !== 'none';
      panel.appendChild(b);
    }
    panel.appendChild(el('div', 'menu-note', t('play.mapSwitchNote')));
  }

  private openIntro(next: 'close' | 'start' | 'enter'): void {
    this.introNext = next;
    this.introPage = 0;
    this.show('intro');
  }

  /** The last page's button and "Skip"; called from a click, so the mouse can be captured. */
  private finishIntro(): void {
    if (this.introNext === 'start') this.actions.startGame();
    else if (this.introNext === 'enter') this.actions.enterMultiplayer();
    else this.show('main');
  }

  private buildIntro(panel: HTMLElement): void {
    const pages = introPages(this.actions.map);
    const page = pages[this.introPage];
    const last = this.introPage === pages.length - 1;
    this.title(panel, t(page.title));
    for (const line of page.lines) panel.appendChild(el('p', 'intro-line', t(line)));
    if (this.introPage === 0) panel.appendChild(el('p', 'intro-warning', t('intro.warning')));
    panel.appendChild(el('div', 'menu-note intro-page', t('intro.page', { current: this.introPage + 1, total: pages.length })));
    if (last) {
      panel.appendChild(this.button(t(this.introNext === 'close' ? 'intro.close' : 'intro.start'), () => this.finishIntro(), 'primary'));
    } else {
      panel.appendChild(this.button(t('intro.next'), () => {
        this.introPage += 1;
        this.show('intro');
      }, 'primary'));
    }
    if (this.introPage > 0) {
      panel.appendChild(this.button(t('intro.prev'), () => {
        this.introPage -= 1;
        this.show('intro');
      }, 'secondary'));
    }
    if (!last) panel.appendChild(this.button(t('intro.skip'), () => this.finishIntro(), 'secondary'));
  }

  /** Character picker (shared by the Play and Multiplayer screens). The choice is stored in the settings. */
  private characterSelect(panel: HTMLElement): void {
    panel.appendChild(el('div', 'menu-label', t('play.character')));
    const select = el('select', 'menu-select');
    for (const c of CHARACTERS) {
      const o = el('option', '', characterName(c.id));
      o.value = c.id;
      o.selected = this.settings.value.character === c.id;
      select.appendChild(o);
    }
    select.addEventListener('change', () => this.settings.update({ character: select.value }));
    panel.appendChild(select);
  }

  private buildMultiplayer(panel: HTMLElement): void {
    this.title(panel, t('mp.title'));
    const rooms = this.rooms;
    if (!rooms) {
      panel.appendChild(el('div', 'menu-status offline', t('mp.notAvailable')));
      panel.appendChild(el('div', 'menu-note', t('mp.notAvailableNote')));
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
    this.roomStatus(panel);
    this.mapSelect(panel, 'multiplayer');
    panel.appendChild(el('div', 'menu-label', t('mp.yourName')));
    const name = el('input', 'menu-input');
    name.type = 'text';
    name.maxLength = 16;
    name.placeholder = t('mp.guest');
    name.value = this.draftName;
    name.addEventListener('input', () => (this.draftName = name.value));
    panel.appendChild(name);
    this.characterSelect(panel);
    const create = this.button(busy ? t('mp.wait') : t('mp.create'), () => void rooms.createRoom(this.draftName.trim() || t('mp.guest'), this.settings.value.character));
    create.disabled = busy;
    panel.appendChild(create);
    panel.appendChild(el('div', 'menu-label', t('mp.roomCode')));
    const code = el('input', 'menu-input');
    code.type = 'text';
    code.maxLength = 8;
    code.placeholder = 'ABCD';
    code.value = this.draftCode;
    code.addEventListener('input', () => (this.draftCode = code.value));
    panel.appendChild(code);
    const join = this.button(t('mp.join'), () => void rooms.joinRoom(this.draftCode, this.draftName.trim() || t('mp.guest'), this.settings.value.character));
    join.disabled = busy;
    panel.appendChild(join);
    this.back(panel, 'main');
  }

  private buildRoom(panel: HTMLElement, rooms: RoomClient): void {
    const st = rooms.state;
    const label: Record<string, string> = {
      connected: t('mp.conn.connected'),
      connecting: t('mp.conn.connecting'),
      reconnecting: t('mp.conn.reconnecting'),
      disconnected: t('mp.conn.disconnected'),
    };
    panel.appendChild(el('div', st.connection === 'connected' ? 'menu-status online' : 'menu-status offline', label[st.connection] ?? ''));
    if (st.error) panel.appendChild(el('div', 'menu-status offline', st.error));
    panel.appendChild(el('div', 'menu-label', t('mp.roomCode')));
    panel.appendChild(el('div', 'room-code', st.roomCode ?? ''));
    panel.appendChild(el('div', 'menu-label', t('mp.players', { count: st.players.length })));
    const list = el('div', 'player-list');
    for (const p of st.players) {
      const row = el('div', p.id === st.playerId ? 'player-row me' : 'player-row');
      const tags = [p.host ? t('mp.tag.host') : '', p.id === st.playerId ? t('mp.tag.you') : '', p.connected ? '' : t('mp.tag.disconnected')].filter(Boolean);
      row.append(el('span', '', p.name + (tags.length ? ` (${tags.join(', ')})` : '')), el('span', p.ready ? 'ready-yes' : 'ready-no', p.ready ? t('mp.ready') : t('mp.notReady')));
      list.appendChild(row);
    }
    panel.appendChild(list);
    if (st.phase === 'lobby') {
      const me = st.players.find((p) => p.id === st.playerId);
      const connected = st.connection === 'connected';
      const ready = this.button(me?.ready ? t('mp.notReady') : t('mp.ready'), () => rooms.setReady(!me?.ready), me?.ready ? 'selected' : '');
      ready.disabled = !connected || !me;
      panel.appendChild(ready);
      const start = this.button(t('mp.start'), () => rooms.start(), 'primary');
      start.disabled = !connected || !rooms.canStart;
      panel.appendChild(start);
      panel.appendChild(
        el('div', 'menu-note', rooms.isHost ? t('mp.hostNote') : t('mp.guestNote')),
      );
    } else if (st.phase === 'playing') {
      panel.appendChild(el('div', 'menu-status online', t('mp.started')));
      panel.appendChild(this.button(t('mp.enter'), () => this.openIntro('enter'), 'primary'));
    } else {
      panel.appendChild(el('div', 'menu-note', t('mp.over')));
    }
    panel.appendChild(this.button(t('mp.leave'), () => rooms.leave(), 'secondary'));
    panel.appendChild(el('div', 'menu-note', t('mp.leaveNote')));
    panel.appendChild(this.button(t('mp.backStay'), () => this.show('main'), 'secondary'));
  }

  private buildCredits(panel: HTMLElement): void {
    this.title(panel, t('credits.title'));
    panel.append(
      el('div', 'menu-note', t('credits.line1')),
      el('div', 'menu-note', t('credits.line2')),
      el('div', 'menu-note', t('credits.assets')),
      ...ASSET_CREDITS.map((c) => el('div', 'menu-note', creditLine(c))),
      el('div', 'menu-note', t('credits.changes')),
    );
    this.back(panel, 'main');
  }

  private buildPause(panel: HTMLElement): void {
    this.title(panel, t('pause.title'));
    panel.append(
      this.button(t('pause.resume'), () => this.actions.resumeGame(), 'primary'),
      this.button(t('menu.settings'), () => {
        this.settingsReturn = 'pause';
        this.show('settings');
      }),
      this.button(this.rooms?.state.stage === 'inRoom' ? t('pause.quitRoom') : t('pause.quit'), () => this.actions.quitToMenu(), 'secondary'),
    );
  }

  private buildSettings(panel: HTMLElement): void {
    this.title(panel, t('settings.title'));
    const s = this.settings.value;
    const volume = SETTING_LIMITS.volume;
    this.slider(panel, t('settings.master'), s.masterVolume, volume.min, volume.max, 0.05, (v) => this.settings.update({ masterVolume: v }), pct);
    this.slider(panel, t('settings.music'), s.musicVolume, volume.min, volume.max, 0.05, (v) => this.settings.update({ musicVolume: v }), pct);
    this.slider(panel, t('settings.sfx'), s.sfxVolume, volume.min, volume.max, 0.05, (v) => this.settings.update({ sfxVolume: v }), pct);
    const sens = SETTING_LIMITS.mouseSensitivity;
    this.slider(panel, t('settings.sensitivity'), s.mouseSensitivity, sens.min, sens.max, 0.05, (v) => this.settings.update({ mouseSensitivity: v }), (v) => `${v.toFixed(2)}x`);
    const scale = SETTING_LIMITS.renderScale;
    this.slider(panel, t('settings.renderScale'), s.renderScale, scale.min, scale.max, 0.05, (v) => this.settings.update({ renderScale: v }), pct);
    const bright = SETTING_LIMITS.brightness;
    this.slider(panel, t('settings.brightness'), s.brightness, bright.min, bright.max, 0.05, (v) => this.settings.update({ brightness: v }), pct);

    const row = el('label', 'menu-row');
    row.appendChild(el('span', '', t('settings.quality')));
    const select = el('select', 'menu-select');
    for (const q of ['low', 'medium', 'high'] as const) {
      const o = el('option', '', t(`settings.quality.${q}`));
      o.value = q;
      o.selected = s.graphicsQuality === q;
      select.appendChild(o);
    }
    select.addEventListener('change', () => this.settings.update({ graphicsQuality: select.value as Settings['graphicsQuality'] }));
    row.appendChild(select);
    panel.appendChild(row);
    const langRow = el('label', 'menu-row');
    langRow.appendChild(el('span', '', t('settings.language')));
    const langSelect = el('select', 'menu-select');
    for (const l of LANGUAGES) {
      const o = el('option', '', l.label);
      o.value = l.id;
      o.selected = s.language === l.id;
      langSelect.appendChild(o);
    }
    langSelect.addEventListener('change', () => {
      this.settings.update({ language: sanitizeLanguage(langSelect.value) });
      this.show('settings');
    });
    langRow.appendChild(langSelect);
    panel.appendChild(langRow);
    panel.appendChild(el('div', 'menu-note', t('settings.qualityNote')));

    this.select(panel, t('settings.scares'), s.jumpScares, ['off', 'low', 'normal', 'high'], (v) => t(`settings.scares.${v}` as const), (v) => this.settings.update({ jumpScares: v }));
    this.select(panel, t('settings.scareMax'), s.scareMaxIntensity, ['subtle', 'standard', 'full'], (v) => t(`settings.scareMax.${v}` as const), (v) => this.settings.update({ scareMaxIntensity: v }));
    this.select(panel, t('settings.reduceFlashing'), s.reduceFlashing, ['auto', 'on', 'off'], (v) => t(`settings.reduceFlashing.${v}` as const), (v) => this.settings.update({ reduceFlashing: v }));
    const sv = SETTING_LIMITS.scareVolume;
    this.slider(panel, t('settings.scareVolume'), s.scareVolume, sv.min, sv.max, 0.05, (v) => this.settings.update({ scareVolume: v }), pct);
    if (this.actions.previewScare) panel.appendChild(this.button(t('settings.scarePreview'), () => this.actions.previewScare?.(), 'secondary'));
    panel.appendChild(el('div', 'menu-note', t('settings.scareNote')));
    this.select(panel, t('settings.ambient'), s.ambientEvents, ['off', 'low', 'normal', 'high'], (v) => t(`settings.ambient.${v}` as const), (v) => this.settings.update({ ambientEvents: v }));
    panel.appendChild(el('div', 'menu-note', t('settings.ambientNote')));

    panel.appendChild(
      this.button(t('settings.reset'), () => {
        this.settings.reset();
        this.show('settings');
      }, 'secondary'),
    );
    this.back(panel, this.settingsReturn);
  }

  private select<T extends string>(panel: HTMLElement, label: string, value: T, values: readonly T[], text: (v: T) => string, onChange: (v: T) => void): void {
    const row = el('label', 'menu-row');
    row.appendChild(el('span', '', label));
    const select = el('select', 'menu-select');
    for (const v of values) {
      const o = el('option', '', text(v));
      o.value = v;
      o.selected = v === value;
      select.appendChild(o);
    }
    select.addEventListener('change', () => onChange(select.value as T));
    row.appendChild(select);
    panel.appendChild(row);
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
