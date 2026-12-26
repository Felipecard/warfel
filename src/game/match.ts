import { Battle } from '../shared/battle'
import { type Role, type Structure, type Faction, type Buildable } from '../config/factions'
import { buildings, economy, fall, rules, world, zone, type Difficulty } from '../config/rules'
import { nextEra, troopStats, upgraded } from '../config/eras'
import { approach, copy, distance, formation, inside, separate } from './movement'
import { emptyStats, type Unit, type Building, type Point, type Effect, type Order, type Side, type ObjectOnMap, type Target } from './types'
import { EnemyAI } from './ai'
import { needsWork, work, produce } from './economy'
import { afterFight, damaged, fight, guard } from './combat'

const mirror = (p: Point) => ({ x: world.width - p.x, y: world.height - p.y })

export class Match extends Battle {
  readonly ai?: EnemyAI
  private accumulator = 0
  private nextId = 0
  onUnitEvent?: (event: 'attack' | 'trained' | 'workerOrder' | 'death' | 'pickaxe' | 'hammer', unit: Unit) => void =
    (event,u) => this.onSound?.({event,side:u.side,role:u.role})
  onBuildingEvent?: (event: 'completed' | 'damaged' | 'destroyed' | 'advanced', building: Building) => void =
    (event,b) => this.onSound?.({event,side:b.side})

  constructor(player: Faction, enemy: Faction, useAI = true, difficulty: Difficulty = 'normal') {
    super([
      { faction: player, gold: economy.gold, era: 1, stats: emptyStats() },
      { faction: enemy, gold: economy.gold, era: 1, stats: emptyStats() }
    ],0,false)
    if (useAI) this.ai = new EnemyAI(difficulty)
    for (const side of [0, 1] as const) {
      const at = side === 0 ? copy : mirror
      this.addBuilding(side, 'main', at(world.home))
      for (let i = 0; i < economy.workers; i++) {
        this.addUnit(side, 'worker', at({
          x: world.workerStart.x + i % 2 * world.workerSpacing,
          y: world.workerStart.y + Math.floor(i / 2) * world.workerSpacing
        }))
      }
      this.addMine(at(world.gold))
      for (const r of world.rocks) this.rocks.push({ ...at(r), kind: 'rock', id: ++this.nextId, radius: r.radius })
    }
    this.addMine(world.centerGold)
  }

  private addMine(p: Point) {
    this.mines.push({ ...p, id: ++this.nextId, kind: 'mine', gold: economy.mineGold, radius: world.mineRadius })
  }

  private addBuilding(side: Side, type: Structure, p: Point) {
    const { radius } = buildings[type]
    const hp = upgraded(buildings[type].hp,this.players[side].era)
    const main = type === 'main'
    const b: Building = {
      ...copy(p), side, type, id: ++this.nextId, kind: 'building', radius,
      hp: main ? hp : hp * rules.foundationHp, maxHp: hp, progress: main ? 1 : 0, queue: []
    }
    this.buildings.push(b)
    return b
  }

  addUnit(side: Side, role: Role, p: Point) {
    const stats = troopStats(this.faction(side).units[role],role,this.players[side].era)
    const unit: Unit = {
      ...copy(p), side, role, stats, id: ++this.nextId, kind: 'unit', hp: stats.hp, maxHp: stats.hp,
      radius: stats.radius, cargo: 0, order: { type: 'idle' }, path: [], cooldown: 0,
      facing: 'down', moving: false, walkDistance: 0
    }
    this.units.push(unit)
    return unit
  }

  advanceEra(home: Building) {
    const player = this.players[home.side]
    const next = nextEra(player.era)
    if (!next || this.winner !== undefined || home !== this.home(home.side) ||
        home.hp <= 0 || home.progress < 1 || player.advancingUntil !== undefined ||
        player.gold < next.cost) return false
    player.gold -= next.cost
    player.advancingUntil = this.time + next.time
    return true
  }

  private updateEra(side: Side) {
    const player = this.players[side]
    if (player.advancingUntil === undefined || this.time + 1e-8 < player.advancingUntil) return
    const home = this.home(side)
    const next = nextEra(player.era)
    if (!home || home.hp <= 0 || !next) return
    player.era = next.number
    player.advancingUntil = undefined
    // Mantém a fração de vida, inclusive em obras e prédios danificados.
    for (const b of this.buildings) {
      if (b.side !== side || b.hp <= 0) continue
      const maxHp = upgraded(buildings[b.type].hp,player.era)
      b.hp = (b.hp / b.maxHp) * maxHp
      b.maxHp = maxHp
    }
    for (const u of this.units) {
      if (u.side !== side || u.role === 'worker' || u.hp <= 0) continue
      u.stats = troopStats(this.faction(side).units[u.role],u.role,player.era)
      u.hp = (u.hp / u.maxHp) * u.stats.hp
      u.maxHp = u.stats.hp
    }
    this.onBuildingEvent?.('advanced',home)
  }

  enqueue(b: Building, role: Role) {
    const cost = this.faction(b.side).units[role].cost
    const player = this.players[b.side]
    if (this.winner !== undefined || b.hp <= 0 || b.progress < 1 || player.gold < cost || b.queue.length >= rules.queueLimit ||
        buildings[b.type].trains !== role || !this.population(b.side).free) return false
    player.gold -= cost
    b.queue.push({ role, elapsed: 0 })
    return true
  }

  // Cancela um item da fila e devolve todo o ouro, mesmo se já estiver em produção.
  dequeue(b: Building, index: number) {
    const item = b.queue[index]
    if (this.winner !== undefined || !item || b.hp <= 0) return false
    b.queue.splice(index, 1)
    this.players[b.side].gold += this.faction(b.side).units[item.role].cost
    return true
  }

  setRally(b: Building, p: Point) {
    if (this.winner !== undefined || b.hp <= 0 || !buildings[b.type].trains || !inside(p, 0)) return false
    b.rally = copy(p)
    return true
  }

  build(worker: Unit, p: Point, type: Buildable) {
    const player = this.players[worker.side]
    const { cost } = buildings[type]
    if (this.winner !== undefined || worker.role !== 'worker' || worker.hp <= 0 ||
        player.gold < cost || !this.validSite(p,type)) return false
    player.gold -= cost
    const site = this.addBuilding(worker.side, type, p)
    this.order(worker, { type: 'build', site: site.id, time: 0 })
    this.onUnitEvent?.('workerOrder', worker)
    return true
  }

  order(u: Unit, order: Order) {
    u.order = order
    if (order.type === 'move') u.strikeFacing = undefined
    u.path = []
    u.destination = undefined
  }

  command(group: Unit[], p: Point, obj?: ObjectOnMap) {
    if (!group.length || this.winner !== undefined) return
    const workers = group.filter(u => u.role === 'worker')
    if (obj && 'side' in obj && obj.side !== group[0].side) {
      for (const u of group) this.order(u, { type: 'attack', target: obj.id })
      this.effect('command', obj)
      return
    } else if (obj?.kind === 'mine' && workers.length) {
      if (!obj.gold) return 'Mina esgotada.'
      for (const u of workers) this.order(u, {
        type: 'gather', mine: obj.id, phase: u.cargo ? 'return' : 'travel', time: 0
      })
    } else if (obj?.kind === 'building' && needsWork(obj) && workers.length) {
      const current = this.units.find(u => u.order.type === 'build' && u.order.site === obj.id)
      if (current && current !== workers[0]) this.order(current, { type: 'idle' })
      this.order(workers[0], { type: 'build', site: obj.id, time: 0 })
    } else {
      for (const slot of formation(group, p)) this.order(slot.unit, { type: 'move', goal: slot.goal })
      this.effect('move', p)
      if (workers.length) this.onUnitEvent?.('workerOrder', workers[0])
      return
    }
    this.effect('command', obj)
    this.onUnitEvent?.('workerOrder', workers[0])
  }

  effect(type: Effect['type'], p: Point & { side?: Side }, text?: string, end?: Point) {
    const duration = type === 'gold' ? 1 : type === 'shot' ? 0.3 : 0.45
    this.effects.push({ type, ...copy(p), side: p.side, age: 0, duration, text, end: end && copy(end) })
  }

  private removeDead(dead: Target[]) {
    for (const obj of dead) {
      const { x, y, radius, side } = obj
      if (obj.kind === 'unit') {
        this.effects.push({ type: 'death', x, y, radius, side, era: this.players[side].era, facing: obj.facing, role: obj.role,
          age: 0, duration: fall.landing + fall.rest + fall.fade })
        this.players[side].stats.lost++
        this.onUnitEvent?.('death', obj)
      } else {
        this.effects.push({ type: 'collapse', x, y, radius, age: 0, duration: .85 })
        this.players[side].stats.razed++
        this.onBuildingEvent?.('destroyed', obj)
        if (obj.type === 'main') {
          this.winner = side === 0 ? 1 : 0
          this.reason = 'destroyed'
        }
      }
    }
    this.units = this.units.filter(u => u.hp > 0)
    this.buildings = this.buildings.filter(b => b.hp > 0)
    for (const u of this.units) {
      const o = u.order
      if (dead.some(d => ('target' in o && o.target === d.id) || ('site' in o && o.site === d.id))) {
        this.order(u, afterFight(o))
      }
    }
  }

  // Maioria de unidades de combate dentro do círculo enche a barra; empate congela.
  private updateZone(dt: number) {
    if (this.time < zone.opensAt) return
    const count = [0, 0]
    for (const u of this.units) {
      if (u.hp > 0 && u.role !== 'worker' && distance(u, zone) <= zone.radius) count[u.side]++
    }
    const state = this.zone
    state.contested = count[0] > 0 && count[1] > 0
    state.holder = count[0] > count[1] ? 0 : count[1] > count[0] ? 1 : undefined
    if (state.holder === undefined) return
    const control = state.control[state.holder] = Math.min(1, state.control[state.holder] + dt / zone.hold)
    if (control >= 1 && this.winner === undefined) {
      this.winner = state.holder
      this.reason = 'zone'
    }
  }

  debugInfo() {
    return `Ouro ${this.players[0].gold} · IA ${this.players[1].gold}\n${this.ai?.state} · Ondas ${this.ai?.waves}`
  }

  update(dt: number) {
    this.accumulator += dt
    while (this.accumulator >= rules.step) {
      this.step()
      this.accumulator -= rules.step
    }
  }

  step(dt = rules.step) {
    if (this.winner !== undefined) {
      // A partida está decidida, mas o desabamento e as quedas seguem animando.
      this.effects = this.effects.filter(e => (e.age += dt) < e.duration)
      return
    }
    this.time += dt
    this.effects = this.effects.filter(e => (e.age += dt) < e.duration)
    this.updateEra(0)
    this.updateEra(1)
    this.ai?.step(this, dt)
    for (const b of this.buildings) {
      produce(this, b, dt)
      guard(this, b, dt)
    }
    const obstacles = this.obstacles
    for (const u of this.units) {
      if (u.hp <= 0) continue
      u.moving = false
      u.cooldown = Math.max(0, u.cooldown - dt)
      if (u.order.type === 'move') {
        if (approach(u, u.order.goal, 2, dt, obstacles)) this.order(u, { type: 'idle' })
      } else if (u.role === 'worker' && u.order.type !== 'attack') work(this, u, dt, obstacles)
      else fight(this, u, dt, obstacles)
      if (!u.moving) u.walkDistance = 0
      if (u.moving || !u.cooldown) u.strikeFacing = undefined
    }
    const dead = [...this.units, ...this.buildings].filter(o => o.hp <= 0)
    if (dead.length) this.removeDead(dead)
    if (this.winner === undefined) this.updateZone(dt)
    for (const b of this.buildings) {
      if (!damaged(b)) b.damagedAt = undefined
      else if (b.damagedAt === undefined) {
        b.damagedAt = this.time
        this.onBuildingEvent?.('damaged', b)
      }
    }
    separate(this.units, this.obstacles)
  }
}
