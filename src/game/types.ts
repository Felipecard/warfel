import type { Faction, Role, Structure, UnitStats } from '../config/factions'
import type { Era } from '../config/eras'

export type Side = 0 | 1
export type Facing = 'down' | 'up' | 'left' | 'right'
export interface Resources { gold: number }
// Totais da partida mostrados no quadro final.
export interface Stats {
  trained: Record<Role, number>
  mined: number
  lost: number
  built: number
  razed: number
}
export const emptyStats = (): Stats => ({ trained: { worker: 0, melee: 0, ranged: 0 }, mined: 0, lost: 0, built: 0, razed: 0 })
export interface Player extends Resources {
  faction: Faction
  era: Era
  advancingUntil?: number
  stats: Stats
}
export interface Point { x: number; y: number }
export interface Circle extends Point { radius: number }
interface Entity extends Circle { id: number }
export interface Mine extends Entity, Resources { kind: 'mine' }
export interface Rock extends Entity { kind: 'rock' }
interface Owned extends Entity { side: Side; hp: number; maxHp: number }
export interface Production { role: Role; elapsed: number }
export interface Building extends Owned {
  kind: 'building'
  type: Structure
  progress: number
  damagedAt?: number
  queue: Production[]
  // Destino das unidades recém-treinadas.
  rally?: Point
  // Recarga das flechas da torre.
  cooldown?: number
}
export type Order =
  | { type: 'idle' }
  | { type: 'move'; goal: Point }
  // resume guarda o trabalho que o operário interrompeu para revidar.
  | { type: 'attack'; target: number; origin?: Point; resume?: Order }
  | { type: 'raid'; target: number }
  | { type: 'build'; site: number; time: number }
  | { type: 'gather'; mine: number; phase: 'travel' | 'mining' | 'return' | 'deposit'; time: number }
export interface Unit extends Owned {
  kind: 'unit'
  role: Role
  stats: UnitStats
  order: Order
  cargo: number
  cooldown: number
  strikeFacing?: Facing
  facing: Facing
  walkDistance: number
  moving: boolean
  path: Point[]
  destination?: Point
}
export type Target = Building | Unit
export type Obstacle = Building | Rock | Mine
export type ObjectOnMap = Target | Rock | Mine
export interface Effect extends Point {
  type: 'gold' | 'hit' | 'shot' | 'move' | 'command'
  side?: Side
  end?: Point
  text?: string
  age: number
  duration: number
}
export interface Fall extends Pick<Unit,'x'|'y'|'radius'|'role'|'side'|'facing'> {
  type: 'death'
  era: Era
  age: number
  duration: number
}
export interface Collapse extends Circle {
  type: 'collapse'
  age: number
  duration: number
}
