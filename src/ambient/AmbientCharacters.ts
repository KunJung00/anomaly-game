/**
 * The ambient characters (6 ghosts, 6 normal NPCs), shipped from `public/characters/ambient/`. The ghosts are low-poly
 * GLB files made by `tools/characters/ambient_specs.js`, the NPCs detailed ones made by `tools/characters/sculpt`;
 * all have the skeleton of the playable characters. This list must match the files; a test checks both.
 */
export type AmbientCharacterKind = 'ghost' | 'npc';

export interface AmbientCharacterDef {
  /** `GHOST-01`..`GHOST-06`, `NPC-01`..`NPC-06` (the ids used by the event database). */
  id: string;
  name: string;
  kind: AmbientCharacterKind;
  /** File name without extension, in `public/characters/ambient/`. */
  file: string;
  /** Standing height in metres (about 1.8 for adults). */
  heightM: number;
  /** Animation clips in the file besides the four every character has (Idle, Walk, Run, Turn). */
  clips: readonly string[];
}

/** Clips every ambient character has. */
export const BASE_CLIPS = ['Idle', 'Walk', 'Run', 'Turn'] as const;

export const AMBIENT_CHARACTERS: readonly AmbientCharacterDef[] = [
  { id: 'GHOST-01', name: 'Faceless', kind: 'ghost', file: 'ghost_01_faceless', heightM: 1.8, clips: ['Stand', 'Stare', 'WalkSlow', 'Disappear'] },
  { id: 'GHOST-02', name: 'Passenger', kind: 'ghost', file: 'ghost_02_passenger', heightM: 1.8, clips: ['Stand', 'WalkSlow', 'Disappear'] },
  { id: 'GHOST-03', name: 'Old Guard', kind: 'ghost', file: 'ghost_03_old_guard', heightM: 1.8, clips: ['Stand', 'Stare', 'Disappear'] },
  { id: 'GHOST-04', name: 'Lost Child', kind: 'ghost', file: 'ghost_04_lost_child', heightM: 1.25, clips: ['Stand', 'Sit', 'PeekRight', 'WalkSlow', 'Disappear'] },
  { id: 'GHOST-05', name: 'Crawler', kind: 'ghost', file: 'ghost_05_crawler', heightM: 1.8, clips: ['Stand', 'Crawl', 'Disappear'] },
  { id: 'GHOST-06', name: 'Forgotten', kind: 'ghost', file: 'ghost_06_forgotten', heightM: 1.8, clips: ['Stand', 'Stare', 'Fade', 'WalkSlow', 'Disappear'] },
  { id: 'NPC-01', name: 'Waiting Passenger', kind: 'npc', file: 'npc_01_waiting_passenger', heightM: 1.8, clips: ['CheckWatch', 'LookAround', 'PhoneCall'] },
  { id: 'NPC-02', name: 'Security Patrol', kind: 'npc', file: 'npc_02_security_patrol', heightM: 1.8, clips: ['LookLeftRight'] },
  { id: 'NPC-03', name: 'Newspaper Reader', kind: 'npc', file: 'npc_03_newspaper_reader', heightM: 1.8, clips: ['SitRead', 'Sit'] },
  { id: 'NPC-04', name: 'Station Cleaner', kind: 'npc', file: 'npc_04_station_cleaner', heightM: 1.8, clips: ['Mop'] },
  { id: 'NPC-05', name: 'Ticket Buyer', kind: 'npc', file: 'npc_05_ticket_buyer', heightM: 1.8, clips: ['UseMachine', 'LookAtMap', 'LookAround'] },
  { id: 'NPC-06', name: 'Passing Commuter', kind: 'npc', file: 'npc_06_passing_commuter', heightM: 1.8, clips: [] },
];

export function ambientCharacter(id: string): AmbientCharacterDef | undefined {
  return AMBIENT_CHARACTERS.find((c) => c.id === id);
}

export function ambientCharacterUrl(base: string, id: string): string {
  const def = ambientCharacter(id);
  if (!def) throw new Error(`Unknown ambient character ${id}`);
  return `${base}characters/ambient/${def.file}.glb`;
}
