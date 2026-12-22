import { getLanguage, setLanguage, t } from '../i18n/I18n';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { GameLoop } from '../core/GameLoop';
import type { Time } from '../core/Time';
import { CameraController, DEFAULT_CAMERA_CONFIG, SHOULDER_CAMERA_CONFIG } from '../engine/CameraController';
import { Renderer } from '../engine/Renderer';
import { SceneManager } from '../engine/SceneManager';
import { DebugOverlay } from '../debug/DebugOverlay';
import { InputManager } from '../input/InputManager';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { PlayerController } from '../player/PlayerController';
import type { GameMap } from '../world/GameMap';
import { GreyboxEnvironment } from '../world/GreyboxEnvironment';
import { AbandonedStation } from '../world/maps/abandoned-station/AbandonedStation';
import { AbandonedHospital } from '../world/maps/abandoned-hospital/AbandonedHospital';
import { Flashlight } from '../player/Flashlight';
import { HospitalGame, LOCAL_PLAYER } from '../hospital/HospitalGame';
import { GhostDirector } from '../hospital/ghosts/GhostDirector';
import { EventAudio } from '../world/maps/abandoned-hospital/events/EventAudio';
import { GHOST_BY_ID } from '../hospital/ghosts/GhostCatalog';
import { preloadGhostSculpts } from '../hospital/ghosts/GhostSculpts';
import type { GhostId } from '../hospital/ghosts/GhostCatalog';
import { HospitalHud } from '../hospital/HospitalHud';
import { HospitalMultiplayerSession } from '../hospital/HospitalMultiplayerSession';
import { playerSpawnAt } from '../world/maps/abandoned-hospital/HospitalLayout';
import { cabHauntSpot } from '../hospital/elevator/ElevatorSpawn';
import type { ElevatorId } from '../hospital/elevator/ElevatorSpawn';
import { isSpaceOpen } from '../world/maps/abandoned-hospital/HospitalAccess';
import { DEFAULT_RULES, validateRules } from '../gameplay/GameRules';
import type { GameRules } from '../gameplay/GameRules';
import { GameController } from '../gameplay/GameController';
import { AudioSystem } from '../audio/AudioSystem';
import { HOSPITAL_AMBIENCE } from '../audio/HospitalAudio';
import { HospitalSoundscape, VoteListener } from '../audio/HospitalSoundscape';
import { STATION_AMBIENCE } from '../audio/StationAudio';
import { browserNetworkDeps } from '../multiplayer/NetworkClient';
import { browserRoomDeps, RoomClient } from '../multiplayer/RoomClient';
import { MultiplayerSession } from '../multiplayer/MultiplayerSession';
import { RemotePlayers } from '../multiplayer/RemotePlayers';
import { GameHud } from '../ui/GameHud';
import { makeRevealShot } from '../ui/RevealShot';
import { MenuSystem } from '../ui/MenuSystem';
import { mapUrl, reopenScreen } from '../ui/MapSelect';
import type { ReopenScreen } from '../ui/MapSelect';
import type { MapId } from '../multiplayer/messages/Messages';
import { QUALITY_PIXEL_RATIO, SettingsStore } from '../ui/Settings';
import type { KeyValueStorage, Settings } from '../ui/Settings';
import { areaAt, AREAS } from '../world/maps/abandoned-station/StationLayout';
import { AmbientDirector } from '../ambient/AmbientDirector';
import { AtmosphereManager } from '../ambient/AtmosphereManager';
import { NpcManager } from '../ambient/NpcManager';
import { GhostManager } from '../ambient/GhostManager';
import { AmbientCharacterModel, AmbientCharacterPool, preloadAmbientCharacters } from '../ambient/AmbientCharacterModel';
import { AMBIENT_CHARACTERS } from '../ambient/AmbientCharacters';
import { anomalyHints } from '../gameplay/AmbientHints';
import { ScareDirector } from '../jumpscare/ScareDirector';
import { ScareOverlay } from '../jumpscare/ScareOverlay';
import { ScarePresenter } from '../jumpscare/ScarePresenter';
import { ScareSilhouette } from '../jumpscare/ScareSilhouette';

/** Initial camera FOV from the project specification (section 11). */
const CAMERA_FOV = 65;

/** Everything that exists only after the asynchronous init has completed. */
interface Session {
  physics: PhysicsWorld;
  environment: GameMap;
  player: PlayerController;
  cameraController: CameraController;
  input: InputManager;
  hint: HTMLElement;
  debug: DebugOverlay;
  game: GameController | null;
  audio: AudioSystem;
  settings: SettingsStore;
  menu: MenuSystem | null;
  rooms: RoomClient | null;
  remote: RemotePlayers;
  mpHud: GameHud | null;
  scares: ScareDirector;
  ambient: AmbientDirector;
  scareOverlay: ScareOverlay;
  scareSilhouette: ScareSilhouette;
}

type Mode = 'menu' | 'playing' | 'paused';

/**
 * Application — top-level bootstrap object for Anomaly Game.
 *
 * Wires renderer, scene, physics, input, player, camera and the Phase 1
 * greybox test environment together. Call `init()` (async, loads the Rapier
 * WASM) before `start()`.
 */
export class Application {
  private readonly root: HTMLElement;
  private readonly renderer: Renderer;
  private revealShot: ((anomalyId: string) => string | null) | null = null;
  /** MAP_002 only: the player's flashlight and its "press F" hint. */
  private flashlight: Flashlight | null = null;
  private flashlightHint: HTMLElement | null = null;
  /** MAP_002 only: rounds, anomalies and the elevator decision. */
  private hospitalGame: HospitalGame | null = null;
  /** MAP_002 only: shows the ghost of the round, when a ghost is the anomaly. */
  private ghostDirector: GhostDirector | null = null;
  /** MAP_002 only: zone beds, far sounds, footsteps, ghost voices and the elevator. */
  private soundscape: HospitalSoundscape | null = null;
  /** Jump scare flash of an anomaly event, 0 to 1 (fades by itself). */
  private eventFlash = 0;
  private eventOverlay: ((dt: number) => void) | null = null;
  /** MAP_002 multiplayer: the running network game and its HUD. */
  private hospitalMulti: HospitalMultiplayerSession | null = null;
  private hospitalMpHud: HospitalHud | null = null;
  private readonly sceneManager: SceneManager;
  private readonly camera: PerspectiveCamera;
  private readonly loop: GameLoop;
  private session: Session | null = null;
  private mode: Mode = 'playing';
  /** The running multiplayer game, if the player has joined one (null in singleplayer). */
  private multi: MultiplayerSession | null = null;
  /** The player pressed Enter Game and is inside the multiplayer world. */
  private inMulti = false;

  constructor(root: HTMLElement) {
    this.root = root;
    this.renderer = new Renderer(root);
    this.sceneManager = new SceneManager();
    this.camera = new PerspectiveCamera(CAMERA_FOV, 1, 0.1, 200);

    this.renderer.onResize((width, height) => {
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
    });

    this.loop = new GameLoop(
      (time) => this.update(time),
      () => this.renderer.render(this.sceneManager.scene, this.camera),
    );
  }

  /** Load asynchronous resources and build the Phase 1 test scene. */
  async init(): Promise<void> {
    const physics = await PhysicsWorld.create();
    // MAP_001 by default; `?map=greybox` loads the Phase 1 test room; `?map=hospital` loads the MAP_002 blockout.
    const mapParam = new URLSearchParams(window.location.search).get('map');
    const environment: GameMap =
      mapParam === 'greybox'
        ? new GreyboxEnvironment(physics)
        : mapParam === 'hospital'
          ? new AbandonedHospital(physics)
          : new AbandonedStation(physics);
    const spawn = new Vector3(environment.spawn.x, environment.spawn.y, environment.spawn.z);
    const player = new PlayerController(physics, spawn);
    let flashlight: Flashlight | null = null;
    if (environment instanceof AbandonedHospital) {
      environment.bindPlayer(() => ({ x: player.position.x, y: -player.position.z }));
      flashlight = new Flashlight();
      this.sceneManager.add(flashlight.root);
      this.flashlight = flashlight;
      this.flashlightHint = createFlashlightHint(this.root);
    }
    physics.syncQueries();

    const input = new InputManager(this.renderer.canvas);
    const cameraController = new CameraController(this.camera, physics, environment instanceof AbandonedHospital ? SHOULDER_CAMERA_CONFIG : DEFAULT_CAMERA_CONFIG);
    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = t('hint.capture');

    if (environment.atmosphere) {
      this.sceneManager.setAtmosphere(environment.atmosphere);
    }
    this.sceneManager.add(environment.root);
    this.sceneManager.add(player.object);
    this.root.appendChild(hint);
    const debug = new DebugOverlay(this.root);

    cameraController.update(0, player.renderPosition, player.collider);
    if (environment instanceof AbandonedHospital) {
      const rules = rulesFromUrl(new URLSearchParams(window.location.search));
      this.hospitalGame = new HospitalGame(this.root, environment, rules, {
        teleportPlayerToSpawn: () => {
          player.teleport(environment.spawn.x, environment.spawn.y, environment.spawn.z, 0);
          cameraController.yaw = 0;
          cameraController.update(0, player.renderPosition, player.collider);
        },
        playerPlan: () => ({ x: player.position.x, y: -player.position.z }),
        // The director is created below, once the audio exists; the hooks look it up when they run.
        haunt: (id) => this.ghostDirector?.queueHaunt(id),
        roundStarted: () => {
          this.ghostDirector?.resetRound();
          this.soundscape?.resetRound();
        },
        buttonPressed: () => this.soundscape?.button(),
      }, roomsFromUrl(new URLSearchParams(window.location.search)));
      // Test hook (only with ?test=1), like the MAP_001 hooks below.
      if (new URLSearchParams(window.location.search).get('test') === '1') {
        (window as unknown as Record<string, unknown>).__hospital = { game: this.hospitalGame, map: environment, events: environment.events, player, flashlight: this.flashlight, camera: cameraController };
      }
    }
    const audio = new AudioSystem();
    let game: GameController | null = null;
    if (environment instanceof AbandonedStation) {
      const rules = rulesFromUrl(new URLSearchParams(window.location.search));
      game = new GameController(this.root, rules, environment.props, {
        teleportPlayerToSpawn: () => {
          player.teleport(environment.spawn.x, environment.spawn.y, environment.spawn.z, 0);
          cameraController.yaw = 0;
          cameraController.update(0, player.renderPosition, player.collider);
        },
        playerPosition: () => player.position,
      }, audio);
      const revealShot = makeRevealShot(this.renderer, this.sceneManager.scene, (id) => environment.props.positionOf(id));
      game.setRevealProvider(revealShot);
      this.revealShot = revealShot;
      for (const emitter of STATION_AMBIENCE) {
        audio.startCue(emitter.key, emitter.cue, emitter.position);
      }
      // Test hook (only with ?test=1): lets automated checks read the round state.
      if (new URLSearchParams(window.location.search).get('test') === '1') {
        (window as unknown as Record<string, unknown>).__anomalyGame = game;
        (window as unknown as Record<string, unknown>).__audio = audio;
        (window as unknown as Record<string, unknown>).__player = player;
      }
    }
    if (environment instanceof AbandonedHospital) {
      for (const emitter of HOSPITAL_AMBIENCE) audio.startCue(emitter.key, emitter.cue, emitter.position);
      if (new URLSearchParams(window.location.search).get('test') === '1') (window as unknown as Record<string, unknown>).__audio = audio;
    }
    const settings = new SettingsStore(safeStorage());
    /** Language the 3D signs were painted in (the map is built before the settings are read). */
    let paintedLanguage = getLanguage();
    const applySettings = (s: Settings): void => {
      audio.setMasterVolume(s.masterVolume);
      audio.setSfxVolume(s.sfxVolume);
      audio.setScareLevel(s.sfxVolume * s.scareVolume);
      cameraController.sensitivityScale = s.mouseSensitivity;
      this.renderer.setResolution(QUALITY_PIXEL_RATIO[s.graphicsQuality], s.renderScale);
      environment.setBrightness?.(s.brightness);
      player.model.setCharacter(s.character);
      setLanguage(s.language);
      if (s.language !== paintedLanguage) {
        paintedLanguage = s.language;
        environment.refreshLanguage?.();
      }
      hint.textContent = t('hint.capture');
      if (this.flashlightHint) this.flashlightHint.textContent = t('hosp.flashlightOut');
      document.documentElement.lang = s.language;
    };
    applySettings(settings.value);
    settings.onChange(applySettings);

    // Jump scares: presentation only. They never touch props, anomalies, rounds, the player or the camera.
    const scareOverlay = new ScareOverlay(this.root);
    const scareSilhouette = new ScareSilhouette();
    this.sceneManager.add(scareSilhouette.root);
    const scarePresenter = new ScarePresenter({
      overlay: scareOverlay,
      silhouette: scareSilhouette,
      lighting: environment instanceof AbandonedStation ? environment.lighting : null,
      audio,
      pose: () => ({ x: player.position.x, y: player.position.y, z: player.position.z, yaw: cameraController.yaw }),
      areaCenter: (id) => AREAS.find((a) => a.id === id)?.center ?? null,
    });
    let ambientRef: AmbientDirector | null = null; // set below; a ghost and a jump scare keep their distance
    const scares = new ScareDirector({
      presenter: scarePresenter,
      ghostNear: () => ambientRef?.ghostNear() ?? false,
      onScareStart: () => ambientRef?.noteScare(),
      settings: () => settings.value,
      prefersReducedMotion: () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : null),
      audioRunning: () => audio.contextState === 'running',
      hidden: () => document.hidden,
      makeSeed: scareSeed,
    });
    if (new URLSearchParams(window.location.search).get('test') === '1') {
      (window as unknown as Record<string, unknown>).__scares = scares;
      (window as unknown as Record<string, unknown>).__scarePresenter = scarePresenter;
    }

    // Ambient events: sound and light only (Phase 1: atmosphere). Read-only look at the active anomalies, so an
    // event that looks like one is not shown at the same time; it never changes any game state.
    const atmosphere = new AtmosphereManager({
      lighting: environment instanceof AbandonedStation ? environment.lighting : null,
      audio,
      pose: () => ({ x: player.position.x, y: player.position.y, z: player.position.z }),
      areaCenter: (id) => AREAS.find((a) => a.id === id)?.center ?? null,
    });
    const npcRoot = new Group();
    npcRoot.name = 'ambient-npcs';
    this.sceneManager.add(npcRoot);
    const npcs = new NpcManager({
      root: npcRoot,
      pool: new AmbientCharacterPool(),
      player: () => ({ x: player.position.x, z: player.position.z }),
    });
    const ghosts = new GhostManager({
      root: npcRoot,
      pool: new AmbientCharacterPool(),
      player: () => ({ x: player.position.x, z: player.position.z }),
      view: () => ({ x: player.position.x, z: player.position.z, yaw: cameraController.yaw }),
      sound: (id, x, z, gain, ref) => {
        atmosphere.playAt(id, x, z, gain, ref);
      },
    });
    const ambient = new AmbientDirector({
      atmosphere,
      npcs,
      ghosts,
      settings: () => settings.value,
      prefersReducedMotion: () => (typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : null),
      audioRunning: () => audio.contextState === 'running',
      hidden: () => document.hidden,
      makeSeed: ambientSeed,
      hints: () => anomalyHints(game?.anomalies.active ?? []),
      types: ['atmosphere', 'normal_npc', 'ghost'],
    });
    ambientRef = ambient;
    if (environment instanceof AbandonedStation) {
      const { webgl } = this.renderer;
      void preloadAmbientCharacters(AMBIENT_CHARACTERS.map((c) => c.id), (texture) => webgl.initTexture(texture));
    }
    if (new URLSearchParams(window.location.search).get('test') === '1') {
      (window as unknown as Record<string, unknown>).__ambient = ambient;
      (window as unknown as Record<string, unknown>).__atmosphere = atmosphere;
      (window as unknown as Record<string, unknown>).__npcs = npcs;
      (window as unknown as Record<string, unknown>).__ghosts = ghosts;
      (window as unknown as Record<string, unknown>).__ambientCharacters = { AmbientCharacterModel, AmbientCharacterPool };
    }

    if (environment instanceof AbandonedHospital && this.hospitalGame && flashlight) {
      const hospital = environment;
      const game = this.hospitalGame;
      const light = flashlight;
      const bed = HOSPITAL_AMBIENCE[0]?.key;
      const soundscape = new HospitalSoundscape({
        effectsBus: () => audio.effectsBus(),
        setBaseLevel: (level, seconds) => {
          if (bed) audio.setCueLevel(bed, level, seconds);
        },
      });
      soundscape.warmUp();
      this.soundscape = soundscape;
      const director = new GhostDirector({
        world: { lighting: hospital.lighting, shadows: hospital.shadows },
        flashlight: light.state,
        sound: (soundId, x, y, gain, ref) => soundscape.ghost(soundId, x, y, gain, ref),
        // Plan position and bearing (0 = north, PI/2 = east): the camera looks along (-sin yaw, -cos yaw) in the world.
        observer: () => ({ x: player.position.x, y: -player.position.z, bearing: -cameraController.yaw, beamLevel: light.level }),
        localPlayerId: () => (this.hospitalMulti ? (this.session?.rooms?.state.playerId ?? LOCAL_PLAYER) : LOCAL_PLAYER),
        roundGhost: () => hospital.ghostPresence.current,
        isOpen: (spaceId) => isSpaceOpen(hospital.openRooms, spaceId),
        hauntSpot: () => cabHauntSpot(hospital.elevator.activeId, player.position.x, -player.position.z, -cameraController.yaw),
        exploring: () => game.currentPhase === 'exploring',
        seed: (new URLSearchParams(window.location.search).get('ghostSeed') ? Number(new URLSearchParams(window.location.search).get('ghostSeed')) : Math.floor(Math.random() * 0x100000000)) >>> 0,
      });
      this.ghostDirector = director;
      this.sceneManager.add(director.root);
      // Anomaly events: their sounds, the jump scare flash, and the screens that show a live camera.
      const eventAudio = new EventAudio(audio);
      const webgl = this.renderer.webgl;
      const scene = this.sceneManager.scene;
      void preloadGhostSculpts((texture) => webgl.initTexture(texture));
      const reduceFlashing = (): boolean => {
        const v = settings.value.reduceFlashing;
        if (v === 'on') return true;
        if (v === 'off') return false;
        return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      };
      hospital.events.setSink({
        sound: (id, x, y, gain, ref) => eventAudio.play(id, x, y, gain, ref),
        flash: (amount) => {
          this.eventFlash = Math.max(this.eventFlash, amount);
        },
        renderView: (camera, target) => {
          const previous = webgl.getRenderTarget();
          // A screen in the world still shows the player when their model is hidden from their own camera.
          const shown = player.object.visible;
          player.object.visible = true;
          webgl.setRenderTarget(target);
          webgl.render(scene, camera);
          webgl.setRenderTarget(previous);
          player.object.visible = shown;
          return true;
        },
      });
      this.eventOverlay = (dt: number) => {
        if (this.eventFlash <= 0) return;
        this.eventFlash = Math.max(0, this.eventFlash - dt * 2.2);
        const f = this.eventFlash;
        scareOverlay.set(f * 0.25, Math.min(1, f * 1.2), reduceFlashing() ? 0 : f * 0.8);
      };
      // Sound is only allowed after a user gesture; the first click or key press is that gesture.
      const unlock = (): void => {
        audio.unlock();
        audio.setPaused(false);
        window.removeEventListener('pointerdown', unlock);
        window.removeEventListener('keydown', unlock);
      };
      window.addEventListener('pointerdown', unlock);
      window.addEventListener('keydown', unlock);
      if (new URLSearchParams(window.location.search).get('test') === '1') {
        ((window as unknown as Record<string, unknown>).__hospital as Record<string, unknown>).ghosts = director;
        ((window as unknown as Record<string, unknown>).__hospital as Record<string, unknown>).soundscape = soundscape;
      }
    }

    const selectMap = (map: MapId, screen: ReopenScreen): void => window.location.assign(mapUrl(window.location.href, map, screen));
    let menu: MenuSystem | null = null;
    let rooms: RoomClient | null = null;
    if (game) {
      const controller = game;
      // Sound is only allowed after a user gesture; the menu clicks are that gesture.
      const begin = (): void => {
        this.setMode('playing');
        audio.unlock();
        audio.setPaused(false);
        input.lockPointer();
      };
      rooms = new RoomClient(browserRoomDeps(browserNetworkDeps()));
      menu = new MenuSystem(this.root, settings, {
        map: 'MAP_001',
        selectMap,
        startGame: () => {
          controller.restart();
          scares.resetSession();
          ambient.resetSession();
          begin();
        },
        resumeGame: begin,
        enterMultiplayer: () => {
          if (!this.multi) return;
          this.inMulti = true;
          begin();
        },
        quitToMenu: () => {
          if (this.inMulti) this.leaveMultiplayer();
          else this.setMode('menu');
        },
        previewScare: () => {
          audio.unlock();
          scares.preview();
        },
      }, rooms);
      input.onPointerLockLost = () => {
        if (this.mode === 'playing') this.setMode('paused');
      };
    } else if (this.hospitalGame) {
      const hg = this.hospitalGame;
      // Sound is only allowed after a user gesture; the menu clicks are that gesture.
      const begin = (): void => {
        this.setMode('playing');
        audio.unlock();
        audio.setPaused(false);
        input.lockPointer();
      };
      rooms = new RoomClient(browserRoomDeps(browserNetworkDeps()));
      rooms.map = 'MAP_002';
      menu = new MenuSystem(this.root, settings, {
        map: 'MAP_002',
        selectMap,
        startGame: () => {
          hg.restart();
          begin();
        },
        resumeGame: begin,
        enterMultiplayer: () => {
          if (!this.hospitalMulti) return;
          this.inMulti = true;
          begin();
        },
        quitToMenu: () => {
          if (this.inMulti) this.leaveMultiplayer();
          else this.setMode('menu');
        },
        previewScare: () => {
          audio.unlock();
        },
      }, rooms);
      input.onPointerLockLost = () => {
        if (this.mode === 'playing') this.setMode('paused');
      };
    }
    const remote = new RemotePlayers();
    this.sceneManager.add(remote.root);
    if (new URLSearchParams(window.location.search).get('test') === '1') {
      (window as unknown as Record<string, unknown>).__remote = remote;
    }
    let mpHud: GameHud | null = null;
    if (game && rooms) {
      const controller = game;
      const roomClient = rooms;
      mpHud = new GameHud(this.root);
      if (this.revealShot) mpHud.setRevealProvider(this.revealShot);
      mpHud.setVisible(false);
      roomClient.onServerMessage = (m) => {
        if (m.type === 'roundStart' && !this.multi) {
          // A multiplayer game starts: take over the world from the singleplayer game.
          controller.anomalies.reset();
          this.multi = new MultiplayerSession(
            {
              teleportToSpawn: () => {
                player.teleport(environment.spawn.x, environment.spawn.y, environment.spawn.z, 0);
                cameraController.yaw = 0;
                cameraController.update(0, player.renderPosition, player.collider);
              },
              teleportTo: (x, y, z) => player.teleport(x, y, z, cameraController.yaw),
              pose: () => ({ x: player.position.x, y: player.position.y, z: player.position.z, yaw: cameraController.yaw }),
              areaId: () => areaAt(player.position.x, player.position.z)?.id ?? null,
              send: (message) => roomClient.send(message),
              players: () => roomClient.state.players,
              myId: () => roomClient.state.playerId,
              totalRounds: () => roomClient.state.totalRounds,
              startingLives: () => roomClient.state.startingLives,
              onScare: (m) => void scares.onServerScare(m, this.scareContext(roomClient.state.playerId, player.position.x, player.position.z)),
              onWorldEvent: (m) => {
                if (this.mode === 'playing') ambient.onWorldEvent(m, this.scareContext(roomClient.state.playerId, player.position.x, player.position.z));
              },
            },
            controller.anomalies,
            remote,
          );
          this.multi.onExit = () => this.leaveMultiplayer();
          if (this.mode === 'playing') {
            // The player was in a singleplayer run: send them to the menu to join with a click.
            this.setMode('menu');
            menu?.show('multiplayer');
          }
        }
        this.multi?.handle(m);
      };
      const menuChange = roomClient.onChange;
      roomClient.onChange = (state) => {
        menuChange(state);
        if (state.stage === 'none') this.endMultiplayer();
      };
    }
    if (environment instanceof AbandonedHospital && this.hospitalGame && rooms) {
      const roomClient = rooms;
      const hospital = environment;
      const hg = this.hospitalGame;
      const ghosts = this.ghostDirector;
      this.hospitalMpHud = new HospitalHud(this.root);
      this.hospitalMpHud.setVisible(false);
      const votes = new VoteListener();
      roomClient.onServerMessage = (m) => {
        if (m.type === 'voteState' && votes.heard(m)) this.soundscape?.button();
        if (m.type === 'roundStart' && !this.hospitalMulti) {
          // A multiplayer game starts: take over the world from the single-player game.
          hg.anomalies.reset();
          ghosts?.setExternal(true);
          ghosts?.cancelAll();
          this.hospitalMulti = new HospitalMultiplayerSession(
            {
              teleportToSpawn: (index) => {
                const spawn = playerSpawnAt(index);
                player.teleport(spawn.x, 0, -spawn.y, 0);
                cameraController.yaw = 0;
                cameraController.update(0, player.renderPosition, player.collider);
              },
              teleportTo: (x, y, z) => player.teleport(x, y, z, cameraController.yaw),
              pose: () => ({ x: player.position.x, y: player.position.y, z: player.position.z, yaw: cameraController.yaw }),
              planPosition: () => ({ x: player.position.x, y: -player.position.z }),
              areaName: () => hospital.areaNameAt(player.position.x, player.position.z),
              send: (message) => roomClient.send(message),
              players: () => roomClient.state.players,
              myId: () => roomClient.state.playerId,
              totalRounds: () => roomClient.state.totalRounds,
              startingLives: () => roomClient.state.startingLives,
              setElevator: (id) => {
                hospital.elevator.setActive(id as ElevatorId);
                this.soundscape?.resetRound();
              },
              setOpenRooms: (ids) => hospital.setOpenRooms(new Set(ids)),
              openRooms: () => hospital.openRooms.size,
              nearLockedDoor: () => hospital.locks.isNear(player.position.x, -player.position.z),
              setDoor: (open) => (open ? hospital.elevator.openDoors() : hospital.elevator.closeDoors()),
              setButtons: (floor) => hospital.elevator.setButtons(floor),
              doorState: () => hospital.elevator.door.state,
              insideCab: () => hospital.elevator.isInside(player.position.x, -player.position.z),
              nearDoor: () => hospital.elevator.isNearDoor(player.position.x, -player.position.z),
              startGhost: (event, elapsedSec) => {
                if (!GHOST_BY_ID.has(event.ghostId as GhostId)) return;
                ghosts?.start({ ...event, ghostId: event.ghostId as GhostId }, elapsedSec);
              },
              cancelGhosts: () => ghosts?.cancelAll(),
            },
            hg.anomalies,
            remote,
          );
          this.hospitalMulti.onExit = () => this.leaveMultiplayer();
          if (this.mode === 'playing') {
            // The player was in a single-player run: send them to the menu to join with a click.
            this.setMode('menu');
            menu?.show('multiplayer');
          }
        }
        this.hospitalMulti?.handle(m);
      };
      const menuChange = roomClient.onChange;
      roomClient.onChange = (state) => {
        menuChange(state);
        if (state.stage === 'none') this.endMultiplayer();
      };
      // Test hook (only with ?test=1): drives the room from a script, like clicking through the menu.
      if (new URLSearchParams(window.location.search).get('test') === '1') {
        const hook = (window as unknown as Record<string, unknown>).__hospital as Record<string, unknown>;
        hook.rooms = roomClient;
        hook.multi = () => this.hospitalMulti;
        hook.enterMultiplayer = () => {
          if (!this.hospitalMulti) return false;
          this.inMulti = true;
          this.setMode('playing');
          return true;
        };
      }
    }
    this.session = { physics, environment, player, cameraController, input, hint, debug, game, audio, settings, menu, rooms, remote, mpHud, scares, ambient, scareOverlay, scareSilhouette };
    if (this.hospitalGame && new URLSearchParams(window.location.search).get('menu') === '0') {
      // QA: skip the menu and start at once.
      this.setMode('playing');
    } else if (game || this.hospitalGame) {
      this.setMode('menu');
      // A room kept from before a reload is only offered in the menu ("Rejoin"); the game never joins by itself.
      const reopen = reopenScreen(window.location.search);
      if (reopen) {
        menu?.show(reopen);
        const url = new URL(window.location.href);
        url.searchParams.delete('open');
        window.history.replaceState(null, '', url);
      }
    } else {
      this.setMode('playing');
    }
  }

  /** Switch between main menu, play and pause; shows/hides the matching UI. */
  private setMode(mode: Mode): void {
    this.mode = mode;
    document.body.dataset.mode = mode;
    const session = this.session;
    if (!session) return;
    const { menu, game, input, audio, mpHud, scares, ambient } = session;
    game?.setHudVisible(mode === 'playing' && !this.inMulti);
    mpHud?.setVisible(mode === 'playing' && this.inMulti);
    this.hospitalGame?.setHudVisible(mode === 'playing' && !this.inMulti);
    this.hospitalMpHud?.setVisible(mode === 'playing' && this.inMulti);
    if (mode === 'playing') {
      menu?.show('none');
    } else {
      input.unlockPointer();
      this.soundscape?.stop();
      audio.setPaused(true);
      scares.cancelAll(0);
      ambient.cancelAll(0);
      menu?.show(mode === 'menu' ? 'main' : 'pause');
    }
  }

  /** Leave the multiplayer game and the room; `endMultiplayer` then cleans the world. */
  private leaveMultiplayer(): void {
    const rooms = this.session?.rooms;
    if (rooms) rooms.leave();
    else this.endMultiplayer();
  }

  /** The multiplayer game is over for this player (left the room or the room is gone): clean the world. */
  private endMultiplayer(): void {
    const session = this.session;
    if (!this.multi && !this.hospitalMulti && !this.inMulti) return;
    const wasInside = this.inMulti;
    this.multi = null;
    this.hospitalMulti = null;
    this.inMulti = false;
    if (this.hospitalGame) {
      this.ghostDirector?.setExternal(false);
      this.ghostDirector?.resetRound();
      this.hospitalGame.anomalies.reset();
      this.hospitalGame.restart();
    }
    if (session) {
      session.remote.setPlayers([]);
      session.scares.resetSession();
      session.ambient.resetSession();
      session.game?.anomalies.reset();
      session.game?.restart();
    }
    if (wasInside) this.setMode('menu');
  }

  /** What the scare director needs to know about the multiplayer game right now. */
  private scareContext(myId: string | null, x: number, z: number): { exploring: boolean; roundId: number; myId: string | null; areaId: string | null; decided: boolean } {
    return {
      exploring: this.multi?.currentPhase === 'exploring',
      roundId: this.multi?.currentRoundId ?? 0,
      myId,
      areaId: areaAt(x, z)?.id ?? null,
      decided: this.multi?.hasDecided ?? false,
    };
  }

  get isRunning(): boolean {
    return this.loop.isRunning;
  }

  start(): void {
    this.loop.start();
  }

  dispose(): void {
    this.loop.stop();
    if (this.session) {
      const { player, environment, input, physics, hint, debug, game, audio, menu, remote, mpHud, scares, ambient, scareOverlay, scareSilhouette } = this.session;
      scares.cancelAll(0);
      ambient.cancelAll(0);
      scareOverlay.dispose();
      scareSilhouette.dispose();
      menu?.dispose();
      mpHud?.dispose();
      remote.dispose();
      game?.dispose();
      this.soundscape?.dispose();
      this.soundscape = null;
      audio.dispose();
      input.dispose();
      debug.dispose();
      player.dispose();
      environment.dispose();
      physics.dispose();
      hint.remove();
      this.hospitalMpHud?.dispose();
      this.hospitalMpHud = null;
      this.hospitalMulti = null;
      this.ghostDirector?.dispose();
      this.ghostDirector = null;
      this.hospitalGame?.dispose();
      this.hospitalGame = null;
      this.flashlight?.dispose();
      this.flashlightHint?.remove();
      this.flashlight = null;
      this.flashlightHint = null;
      this.session = null;
    }
    this.sceneManager.dispose();
    this.renderer.dispose();
  }

  private update(time: Time): void {
    const session = this.session;
    if (!session) {
      return;
    }
    const { physics, player, cameraController, input, hint, debug, environment, game, audio, remote, mpHud, scares, ambient } = session;

    environment.update?.(time.elapsed);

    remote.tick(time.delta);
    if (this.mode !== 'playing') {
      // Menu or pause: the world is frozen (no input, physics, round logic or sound updates).
      input.endFrame();
      hint.style.opacity = '0';
      return;
    }
    if ((game || this.hospitalGame) && input.wasPressed('pause')) {
      this.setMode('paused');
      input.endFrame();
      return;
    }

    const look = input.consumeLookDelta();
    cameraController.look(look.x, look.y);

    physics.step(time.delta, (dt) => player.fixedUpdate(dt, input, cameraController.yaw));
    player.interpolate(physics.alpha);
    player.animate(time.delta);
    cameraController.update(time.delta, player.renderPosition, player.collider);
    player.object.visible = !cameraController.modelHidden;
    this.flashlight?.setBodyVisible(!cameraController.modelHidden);
    if (this.inMulti && this.hospitalMulti) {
      this.hospitalMulti.update(time.delta, {
        floor1: input.wasPressed('decideAnomaly'),
        floor2: input.wasPressed('decideNormal'),
        interact: input.wasPressed('interact'),
        confirm: input.wasPressed('confirm'),
      });
      this.hospitalMpHud?.update(this.hospitalMulti.view());
    } else {
      this.hospitalGame?.update(time.delta, input);
    }
    this.ghostDirector?.update(time.delta);
    if (environment instanceof AbandonedHospital) {
      // Plan position and bearing (0 = north): the same convention as the ghosts' observer.
      environment.events.update(time.delta, { x: player.position.x, y: -player.position.z, bearing: -cameraController.yaw });
      this.eventOverlay?.(time.delta);
      this.soundscape?.update(time.delta, {
        x: player.position.x,
        y: -player.position.z,
        speed: player.horizontalSpeed,
        grounded: player.isGrounded,
        exploring: (this.inMulti && this.hospitalMulti ? this.hospitalMulti.currentPhase : this.hospitalGame?.currentPhase) === 'exploring',
        elevator: { ...environment.elevator.position, door: environment.elevator.door.state },
      });
    }
    if (this.flashlight) {
      this.flashlight.update(time.delta, this.camera, player.renderPosition, this.ghostDirector?.nearestGhostDistance() ?? null, input.wasPressed('flashlightTap'));
      if (this.flashlightHint) this.flashlightHint.style.opacity = this.flashlight.state.needsRecovery ? '1' : '0';
    }

    if (input.wasPressed('toggleDebug')) {
      debug.toggle();
    }
    const info = this.renderer.info;
    debug.update({
      frameDeltaSeconds: time.delta,
      playerPosition: player.position,
      playerSpeed: player.horizontalSpeed,
      playerGrounded: player.isGrounded,
      cameraYaw: cameraController.yaw,
      cameraPitch: cameraController.pitch,
      cameraDistance: cameraController.currentDistance,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      pointerLocked: input.pointerLocked,
      areaName: environment.areaNameAt?.(player.position.x, player.position.z) ?? null,
    });

    audio.setListener(player.renderPosition.x, player.renderPosition.y + 1.6, player.renderPosition.z, cameraController.yaw);
    audio.update(time.delta);
    if (input.wasPressed('decideAnomaly') || input.wasPressed('decideNormal') || input.wasPressed('confirm')) scares.noteDecisionKey();
    if (this.inMulti && this.multi) {
      scares.updateMulti(time.delta, this.scareContext(session.rooms?.state.playerId ?? null, player.position.x, player.position.z));
      ambient.updateMulti(time.delta, this.scareContext(session.rooms?.state.playerId ?? null, player.position.x, player.position.z));
    } else if (game) {
      const state = game.rounds.publicState;
      scares.updateSingle(time.delta, {
        exploring: state.phase === 'exploring',
        roundNumber: state.roundNumber,
        areaId: areaAt(player.position.x, player.position.z)?.id ?? null,
        x: player.position.x,
        z: player.position.z,
      });
      ambient.updateSingle(time.delta, {
        exploring: state.phase === 'exploring',
        roundNumber: state.roundNumber,
        areaId: areaAt(player.position.x, player.position.z)?.id ?? null,
      });
    }
    if (this.inMulti && this.multi) {
      this.multi.update(time.delta, {
        decideAnomaly: input.wasPressed('decideAnomaly'),
        decideNormal: input.wasPressed('decideNormal'),
        confirm: input.wasPressed('confirm'),
      });
      if (this.inMulti) mpHud?.update(this.multi.view());
    } else {
      game?.update(input);
    }

    hint.style.opacity = input.pointerLocked ? '0' : '1';
    input.endFrame();
  }
}

/** Seed of the scare stream: random for every game (so scares are not repeatable), or ?scareSeed= for QA. */
function scareSeed(): number {
  const fixed = Number(new URLSearchParams(window.location.search).get('scareSeed'));
  if (Number.isFinite(fixed) && fixed > 0) return Math.floor(fixed) >>> 0;
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] || 1;
}

function safeStorage(): KeyValueStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Optional QA overrides: ?seed=, ?rounds=, ?lives=, ?chance= (0-1). Invalid values are ignored. */
/** `?rooms=N` (tests and playtests): open N rooms per round on MAP_002 instead of the number for one player. */
function roomsFromUrl(params: URLSearchParams): number | undefined {
  const rooms = Number(params.get('rooms'));
  return Number.isInteger(rooms) && rooms > 0 ? rooms : undefined;
}

function rulesFromUrl(params: URLSearchParams): GameRules {
  const rules: GameRules = { ...DEFAULT_RULES };
  const number = (key: string): number | null => {
    const raw = params.get(key);
    if (raw === null || raw.trim() === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  };
  const seed = number('seed');
  const rounds = number('rounds');
  const lives = number('lives');
  const chance = number('chance');
  if (seed !== null && seed > 0) rules.seed = Math.floor(seed);
  if (rounds !== null) rules.totalRounds = rounds;
  if (lives !== null) rules.startingLives = lives;
  if (chance !== null) rules.anomalyChance = chance;
  return validateRules(rules).length === 0 ? rules : { ...DEFAULT_RULES, seed: rules.seed };
}

/** Seed of the ambient stream: random for every game, or ?ambientSeed= for QA. */
function ambientSeed(): number {
  const fixed = Number(new URLSearchParams(window.location.search).get('ambientSeed'));
  return Number.isFinite(fixed) && fixed !== 0 ? fixed >>> 0 : Math.floor(Math.random() * 0x100000000) >>> 0;
}

/** "Press F" hint shown while the flashlight is off and waits for the recovery press. */
function createFlashlightHint(parent: HTMLElement): HTMLElement {
  const el = document.createElement('div');
  el.textContent = t('hosp.flashlightOut');
  el.style.cssText =
    'position:fixed;left:50%;bottom:12%;transform:translateX(-50%);padding:6px 14px;background:rgba(10,14,16,0.7);' +
    'color:#bcd0d6;font:14px sans-serif;border-radius:4px;pointer-events:none;opacity:0;transition:opacity 0.2s;z-index:5;';
  parent.appendChild(el);
  return el;
}
