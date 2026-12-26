import { factions, type Buildable, type Role } from '../config/factions'
import { buildings, economy, rules, zone } from '../config/rules'
import { distance, inside } from '../game/movement'
import type { Unit, Building, Mine, Rock, Point, Effect, Fall, Collapse, Player, Side, ObjectOnMap } from '../game/types'

export type Cue = {
  event: 'attack' | 'trained' | 'workerOrder' | 'death' | 'pickaxe' | 'hammer' | 'completed' | 'advanced' | 'damaged' | 'destroyed'
  side: Side
  role?: Role
}
export type Visual = Effect | Fall | Collapse
export type Reason = 'destroyed' | 'zone' | 'disconnect'
// control: fração da barra de cada lado (0 a 1). holder: quem tem maioria agora.
// contested: os dois lados têm tropas dentro do círculo.
export interface ZoneState { control: [number, number]; holder?: Side; contested: boolean }

// Superfície comum da cena. Só Match executa as regras da partida.
export abstract class Battle {
  constructor(public players: [Player, Player], readonly side: Side, readonly online: boolean) {}
  get opponent(): Side { return this.side === 0 ? 1 : 0 }
  onSound?: (cue: Cue) => void
  onNotice?: (message: string) => void
  abstract update(dt: number): void
  abstract debugInfo(): string
  abstract command(group: Unit[], p: Point, obj?: ObjectOnMap): string | void
  abstract build(worker: Unit, p: Point, type: Buildable): boolean
  abstract enqueue(building: Building, role: Role): boolean
  abstract dequeue(building: Building, index: number): boolean
  abstract setRally(building: Building, p: Point): boolean
  abstract advanceEra(home: Building): boolean

  units: Unit[] = []
  buildings: Building[] = []
  mines: Mine[] = []
  rocks: Rock[] = []
  effects: Visual[] = []
  time = 0
  winner?: Side
  reason?: Reason
  zone: ZoneState = { control: [0, 0], contested: false }

  get obstacles() { return [...this.buildings, ...this.mines, ...this.rocks] }
  get objects(): ObjectOnMap[] { return [...this.obstacles, ...this.units] }
  faction(side: Side) { return factions[this.players[side].faction] }
  home(side: Side) { return this.buildings.find(b => b.side === side && b.type === 'main') }
  target(id: number) { return this.units.find(u => u.id === id) ?? this.buildings.find(b => b.id === id) }

  population(side: Side) {
    let used = 0, reserved = 0, limit = economy.initialPopulationLimit
    for (const u of this.units) if (u.side === side && u.hp > 0) used++
    for (const b of this.buildings) {
      if (b.side !== side || b.hp <= 0) continue
      if (b.type === 'house' && b.progress >= 1) limit += buildings.house.housing
      reserved += b.queue.length
    }
    return { used, reserved, limit, free: Math.max(0,limit-used-reserved) }
  }

  validSite(p: Point, type: Buildable) {
    const r = buildings[type].radius
    const gap = type === 'house' ? rules.houseGap : rules.buildingGap
    return inside(p, r + gap) &&
      distance(zone, p) >= zone.radius + r &&
      this.obstacles.every(b => distance(b, p) >= b.radius + r +
        (b.kind === 'building' && b.type === 'house' ? rules.houseGap : gap)) &&
      this.units.every(u => distance(u, p) >= u.radius + r)
  }
}
