import { schema, t, type SchemaType } from '@colyseus/schema'

export const PlayerState = schema({
  side: t.uint8(), faction: t.string(), ready: t.boolean(), connected: t.boolean(),
  gold: t.uint32(), era: t.uint8(), advancingUntil: t.float64(),
  trainedWorkers: t.uint16(), trainedMelee: t.uint16(), trainedRanged: t.uint16(),
  mined: t.uint32(), lost: t.uint16(), built: t.uint16(), razed: t.uint16()
}, 'PlayerState')
export type PlayerState = SchemaType<typeof PlayerState>

const position = () => ({ id:t.uint32(), x:t.float32(), y:t.float32(), radius:t.float32() })
const owned = () => ({ ...position(), side:t.uint8(), hp:t.float32(), maxHp:t.float32() })
export const RockState = schema(position(),'RockState')
export const MineState = schema({ ...position(), gold:t.uint32() },'MineState')
export const UnitState = schema({
  ...owned(), role:t.string(), facing:t.string(), moving:t.boolean(), walkDistance:t.float32(),
  cooldown:t.float32(), strikeFacing:t.string(), cargo:t.uint16(),
  order:t.string(), target:t.uint32(), goalX:t.float32(), goalY:t.float32(),
  gatherPhase:t.string(), gatherTime:t.float32()
}, 'UnitState')
export type UnitState = SchemaType<typeof UnitState>

export const BuildingState = schema({
  ...owned(), type:t.string(), progress:t.float32(), damagedAt:t.float64(),
  // Cada prédio treina só um tipo de unidade. Apenas o primeiro item avança.
  queue:t.array('string'), elapsed:t.float32(),
  // Sem ponto de encontro, rallyX fica negativo.
  rallyX:t.float32(), rallyY:t.float32()
}, 'BuildingState')

export const GameState = schema({
  phase:t.string(), tick:t.uint32(), winner:t.int8(), reason:t.string(),
  // Zona da vitória: barra de cada lado e quem domina agora (-1 ninguém).
  zone0:t.float32(), zone1:t.float32(), zoneHolder:t.int8(), zoneContested:t.boolean(),
  players:t.map(PlayerState), units:t.map(UnitState), buildings:t.map(BuildingState),
  mines:t.map(MineState), rocks:t.map(RockState)
}, 'GameState')
export type GameState = SchemaType<typeof GameState>
