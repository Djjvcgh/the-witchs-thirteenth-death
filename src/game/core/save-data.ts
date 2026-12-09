import { ENGRAVING_SLOTS, engravings, spells, weapons } from '../config/arsenal'
import type { EngravingId, SpellId, WeaponId } from '../config/arsenal'
import { MAX_DEATH_MARKS } from '../config/run'
import { roomIds, rooms, shortcutIds, START_ROOM } from '../config/world'
import type { RoomId, ShortcutId } from '../config/world'
import type { Vec2 } from './geometry'

const SAVE_VERSION = 1

export interface SaveData {
  version: typeof SAVE_VERSION
  room: RoomId
  position: Vec2
  lastRestId: string
  deathMarks: number
  ferryCount: number
  openShortcuts: readonly ShortcutId[]
  collectedItems: readonly string[]
  readMemories: readonly string[]
  unlockedWeapons: readonly WeaponId[]
  unlockedSpells: readonly SpellId[]
  unlockedEngravings: readonly EngravingId[]
  engravingSlots: number
  purificationCharges: number
  defeatedEnemies: readonly string[]
}

export function newSave(): SaveData {
  return {
    version: SAVE_VERSION,
    room: START_ROOM,
    position: { ...rooms[START_ROOM].spawn },
    lastRestId: 'sanctuary',
    deathMarks: 0,
    ferryCount: 0,
    openShortcuts: [],
    collectedItems: [],
    readMemories: [],
    unlockedWeapons: ['sword'],
    unlockedSpells: ['fire'],
    unlockedEngravings: [],
    engravingSlots: 1,
    purificationCharges: 0,
    defeatedEnemies: [],
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isCount(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isId)
}

function isKnownList<T extends string>(value: unknown, catalog: readonly T[]): value is T[] {
  return isIdList(value) && value.every((id) => catalog.some((entry) => entry === id))
}

function isPosition(value: unknown, bounds: Vec2): value is Vec2 {
  return isRecord(value) && typeof value.x === 'number' && typeof value.y === 'number'
    && value.x >= 0 && value.x <= bounds.x && value.y >= 0 && value.y <= bounds.y
}

const restIds = Object.values(rooms).flatMap(({ points }) =>
  points.filter(({ kind }) => kind === 'sanctuary' || kind === 'altar').map(({ id }) => id))

export function migrateSave(value: unknown): SaveData | null {
  // The first save format starts at v1. Older formats can be upgraded here before validation.
  if (!isRecord(value) || value.version !== SAVE_VERSION) return null
  const {
    room, position, lastRestId, deathMarks, ferryCount, openShortcuts, collectedItems, readMemories,
    unlockedWeapons, unlockedSpells, unlockedEngravings, engravingSlots, purificationCharges, defeatedEnemies,
  } = value
  const roomId = roomIds.find((id) => id === room)
  if (!roomId || !isPosition(position, rooms[roomId].size)
    || !isId(lastRestId) || !restIds.includes(lastRestId)
    || !isCount(deathMarks, 0, MAX_DEATH_MARKS) || !isCount(ferryCount)
    || !isKnownList(openShortcuts, shortcutIds) || !isIdList(collectedItems) || !isIdList(readMemories)
    || !isKnownList(unlockedWeapons, Object.keys(weapons) as WeaponId[]) || !unlockedWeapons.length
    || !isKnownList(unlockedSpells, Object.keys(spells) as SpellId[]) || !unlockedSpells.length
    || !isKnownList(unlockedEngravings, Object.keys(engravings) as EngravingId[])
    || !isCount(engravingSlots, 1, ENGRAVING_SLOTS) || !isCount(purificationCharges) || !isIdList(defeatedEnemies)) return null

  return {
    version: SAVE_VERSION, room: roomId, position: { x: position.x, y: position.y },
    lastRestId, deathMarks, ferryCount, engravingSlots, purificationCharges,
    openShortcuts: [...new Set(openShortcuts)],
    collectedItems: [...new Set(collectedItems)],
    readMemories: [...new Set(readMemories)],
    unlockedWeapons: [...new Set(unlockedWeapons)],
    unlockedSpells: [...new Set(unlockedSpells)],
    unlockedEngravings: [...new Set(unlockedEngravings)],
    defeatedEnemies: [...new Set(defeatedEnemies)],
  }
}

export function serializeSave(save: SaveData): string {
  return JSON.stringify(save)
}

export function deserializeSave(raw: string | null): SaveData | null {
  if (raw === null) return null
  try {
    return migrateSave(JSON.parse(raw))
  } catch {
    return null
  }
}
