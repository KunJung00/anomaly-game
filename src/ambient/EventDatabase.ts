import type { AmbientEventDef } from './AmbientTypes';

/**
 * The 28 ambient events (8 ghost, 12 normal NPC, 8 atmosphere). `isAnomaly` is always false.
 * Durations/cooldowns are in ms. Location events fire when a player is in one of `areas`.
 * NPC areas are where the NPC is seen: NE-06/07/11 stay in the hall (the entrance has turnstiles), NE-09 in the waiting area,
 * and NPCs never stand still on the platform (a motionless figure there would look like an anomaly).
 * Look-alike guards (`guard`) keep an event away from a similar anomaly that is currently active.
 */
export const AMBIENT_EVENTS: readonly AmbientEventDef[] = [
  {
    eventId: 'GE-01', name: 'Entrance Shadow', eventType: 'ghost', areas: 'A', stationWide: false,
    characterId: 'GHOST-01', triggerType: 'location',
    durationMs: 6000, cooldownMs: 240000, spawnWeight: 3, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'GE-02', name: 'Passing Woman', eventType: 'ghost', areas: 'B', stationWide: false,
    characterId: 'GHOST-02', triggerType: 'location',
    durationMs: 8000, cooldownMs: 240000, spawnWeight: 3, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'GE-03', name: 'Empty Ticket Booth', eventType: 'ghost', areas: 'C', stationWide: false,
    characterId: 'GHOST-03', triggerType: 'location',
    durationMs: 7000, cooldownMs: 300000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'GE-04', name: 'Lost Child', eventType: 'ghost', areas: 'D', stationWide: false,
    characterId: 'GHOST-04', triggerType: 'location',
    durationMs: 10000, cooldownMs: 300000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: 'platformFigure', requires: null,
  },
  {
    eventId: 'GE-05', name: 'Something Behind the Shelves', eventType: 'ghost', areas: 'F', stationWide: false,
    characterId: 'GHOST-05', triggerType: 'location',
    durationMs: 5000, cooldownMs: 300000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'GE-06', name: 'Mirror Passenger', eventType: 'ghost', areas: 'E', stationWide: false,
    characterId: 'GHOST-06', triggerType: 'location',
    durationMs: 2000, cooldownMs: 400000, spawnWeight: 1, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: 'mirror', requires: null,
  },
  {
    eventId: 'GE-07', name: 'Last Passenger', eventType: 'ghost', areas: 'G', stationWide: false,
    characterId: 'GHOST-06', triggerType: 'condition',
    durationMs: 12000, cooldownMs: 400000, spawnWeight: 1, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: 'platformFigure', requires: { eventId: 'AE-01', withinMs: 0 },
  },
  {
    eventId: 'GE-08', name: 'The Other Side', eventType: 'ghost', areas: 'G', stationWide: false,
    characterId: 'GHOST-01', triggerType: 'condition',
    durationMs: 6000, cooldownMs: 500000, spawnWeight: 1, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 60000,
    guard: 'platformFigure', requires: null,
  },
  {
    eventId: 'NE-01', name: 'Waiting at the Info Board', eventType: 'normal_npc', areas: 'B', stationWide: false,
    characterId: 'NPC-01', triggerType: 'random',
    durationMs: 25000, cooldownMs: 120000, spawnWeight: 3, maxPerRound: 2,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'NE-02', name: 'Security Patrol', eventType: 'normal_npc', areas: 'BDG', stationWide: false,
    characterId: 'NPC-02', triggerType: 'random',
    durationMs: 60000, cooldownMs: 240000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'NE-03', name: 'Newspaper Reader', eventType: 'normal_npc', areas: 'D', stationWide: false,
    characterId: 'NPC-03', triggerType: 'random',
    durationMs: 45000, cooldownMs: 180000, spawnWeight: 3, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: 'bench', requires: null,
  },
  {
    eventId: 'NE-04', name: 'Cleaner Mopping', eventType: 'normal_npc', areas: 'BE', stationWide: false,
    characterId: 'NPC-04', triggerType: 'random',
    durationMs: 40000, cooldownMs: 180000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'NE-05', name: 'Ticket Purchase', eventType: 'normal_npc', areas: 'B', stationWide: false,
    characterId: 'NPC-05', triggerType: 'random',
    durationMs: 20000, cooldownMs: 150000, spawnWeight: 3, maxPerRound: 2,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'NE-06', name: 'Passing Commuter', eventType: 'normal_npc', areas: 'B', stationWide: false,
    characterId: 'NPC-06', triggerType: 'random',
    durationMs: 15000, cooldownMs: 90000, spawnWeight: 4, maxPerRound: 3,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'NE-07', name: 'Checking the Watch', eventType: 'normal_npc', areas: 'B', stationWide: false,
    characterId: 'NPC-01', triggerType: 'random',
    durationMs: 12000, cooldownMs: 120000, spawnWeight: 3, maxPerRound: 2,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'NE-08', name: 'Looking at the Map', eventType: 'normal_npc', areas: 'B', stationWide: false,
    characterId: 'NPC-05', triggerType: 'random',
    durationMs: 20000, cooldownMs: 150000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'NE-09', name: 'Phone Call', eventType: 'normal_npc', areas: 'D', stationWide: false,
    characterId: 'NPC-01', triggerType: 'random',
    durationMs: 25000, cooldownMs: 180000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'NE-10', name: 'Sitting Passenger', eventType: 'normal_npc', areas: 'D', stationWide: false,
    characterId: 'NPC-03', triggerType: 'random',
    durationMs: 50000, cooldownMs: 200000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: 'bench', requires: null,
  },
  {
    eventId: 'NE-11', name: 'Lost Tourist', eventType: 'normal_npc', areas: 'B', stationWide: false,
    characterId: 'NPC-05', triggerType: 'random',
    durationMs: 30000, cooldownMs: 200000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'NE-12', name: 'Waiting for the Train', eventType: 'normal_npc', areas: 'G', stationWide: false,
    characterId: 'NPC-06', triggerType: 'condition',
    durationMs: 20000, cooldownMs: 200000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: { eventId: 'AE-02', withinMs: 20000 },
  },
  {
    eventId: 'AE-01', name: 'Train Arrival', eventType: 'atmosphere', areas: 'G', stationWide: true,
    characterId: null, triggerType: 'time',
    durationMs: 14000, cooldownMs: 240000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 45000,
    guard: null, requires: null,
  },
  {
    eventId: 'AE-02', name: 'Announcement', eventType: 'atmosphere', areas: 'ABCDEFG', stationWide: true,
    characterId: null, triggerType: 'time',
    durationMs: 8000, cooldownMs: 300000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 20000,
    guard: null, requires: null,
  },
  {
    eventId: 'AE-03', name: 'Light Flicker', eventType: 'atmosphere', areas: 'ABCDEFG', stationWide: false,
    characterId: null, triggerType: 'random',
    durationMs: 3000, cooldownMs: 150000, spawnWeight: 3, maxPerRound: 2,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: 'electrical', requires: null,
  },
  {
    eventId: 'AE-04', name: 'Power Outage', eventType: 'atmosphere', areas: 'ABCDEFG', stationWide: true,
    characterId: null, triggerType: 'random',
    durationMs: 4000, cooldownMs: 480000, spawnWeight: 1, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 60000,
    guard: 'electrical', requires: null,
  },
  {
    eventId: 'AE-05', name: 'Distant Footsteps', eventType: 'atmosphere', areas: 'ABCDEFG', stationWide: false,
    characterId: null, triggerType: 'random',
    durationMs: 8000, cooldownMs: 200000, spawnWeight: 3, maxPerRound: 2,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'AE-06', name: 'Wind Tunnel', eventType: 'atmosphere', areas: 'FG', stationWide: false,
    characterId: null, triggerType: 'random',
    durationMs: 10000, cooldownMs: 200000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'AE-07', name: 'Door Movement', eventType: 'atmosphere', areas: 'ABCDEFG', stationWide: false,
    characterId: null, triggerType: 'random',
    durationMs: 3000, cooldownMs: 180000, spawnWeight: 2, maxPerRound: 2,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: null,
  },
  {
    eventId: 'AE-08', name: 'Train Departure', eventType: 'atmosphere', areas: 'G', stationWide: true,
    characterId: null, triggerType: 'condition',
    durationMs: 12000, cooldownMs: 240000, spawnWeight: 2, maxPerRound: 1,
    multiplayerSupported: true, isAnomaly: false, enabled: true, minRoundMs: 0,
    guard: null, requires: { eventId: 'AE-01', withinMs: 60000 },
  },
];

export function getAmbientEvent(eventId: string): AmbientEventDef | undefined {
  return AMBIENT_EVENTS.find((e) => e.eventId === eventId);
}
