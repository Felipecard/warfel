import { buildings, economy, rules } from '../config/rules'
import type { Match } from './match'
import type { Building, Obstacle, Unit } from './types'
import { approach, copy, distance, face, inside, offset } from './movement'

// A pose, as faíscas e o som usam o mesmo ponto de contato em cada golpe.
export const miningContact = .52
const miningCycle = (time: number) => time * 3 / economy.gatherTime
const miningHits = (time: number) => Math.floor(miningCycle(time) - miningContact) + 1
// Construir e consertar repetem o mesmo golpe da mineração.
export function miningPhase(u: Unit) {
  const o = u.order
  if (u.moving) return
  if (o.type === 'gather' && o.phase === 'mining') return miningCycle(o.time) % 1
  if (o.type === 'build' && o.time > 0) return miningCycle(o.time) % 1
}

export const needsWork = (b: Building) => b.hp > 0 && (b.progress < 1 || b.hp < b.maxHp)

export function produce(game: Match, b: Building, dt: number) {
  const item = b.queue[0]
  if (!item || b.hp <= 0) return
  // Após a perda de uma casa, preserva o avanço e o ouro já investido.
  const { used, limit } = game.population(b.side)
  if (used >= limit) return
  const stats = game.faction(b.side).units[item.role]
  item.elapsed += dt
  if (item.elapsed < stats.time) return
  // Procura espaço em anéis, começando do lado que aponta para o centro.
  for (let ring = 0; ring < 4; ring++) {
    for (let i = 0; i < 18; i++) {
      const angle = b.side * Math.PI + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI / 9
      const p = offset(b, angle, b.radius + stats.radius + 10 + ring * rules.formationGap)
      if (inside(p, stats.radius) && game.objects.every(o => distance(o, p) >= o.radius + stats.radius)) {
        const unit = game.addUnit(b.side, item.role, p)
        b.queue.shift()
        game.players[b.side].stats.trained[item.role]++
        if (b.rally) {
          // Operário enviado a uma mina começa a minerar; os demais só caminham.
          const mine = game.mines.find(m => m.gold && distance(m, b.rally!) <= m.radius)
          if (mine && unit.role === 'worker') game.order(unit, { type: 'gather', mine: mine.id, phase: 'travel', time: 0 })
          else game.order(unit, { type: 'move', goal: copy(b.rally) })
        }
        game.onUnitEvent?.('trained', unit)
        return
      }
    }
  }
}

export function work(game: Match, u: Unit, dt: number, obstacles: Obstacle[]) {
  const o = u.order
  const idle = () => game.order(u, { type: 'idle' })
  const near = (b: Obstacle) => {
    if (!approach(u, b, b.radius + u.radius + rules.interaction, dt, obstacles)) return false
    face(u, b)
    return true
  }
  if (o.type === 'build') {
    const b = game.buildings.find(b => b.id === o.site)
    if (!b || !needsWork(b)) return idle()
    if (!near(b)) return
    const hits = miningHits(o.time)
    o.time += dt
    if (miningHits(o.time) > hits) game.onUnitEvent?.('hammer', u)
    if (b.progress >= 1) {
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * rules.repairRate * dt)
      if (b.hp >= b.maxHp) idle()
      return
    }
    const delta = Math.min(1 - b.progress, dt / buildings[b.type].time)
    b.progress += delta
    b.hp = Math.min(b.maxHp, b.hp + delta * b.maxHp * (1 - rules.foundationHp))
    if (b.progress >= 1) {
      idle()
      game.players[b.side].stats.built++
      game.onBuildingEvent?.('completed', b)
    }
    return
  }
  if (o.type !== 'gather') return
  const mine = game.mines.find(m => m.id === o.mine)
  const home = game.home(u.side)
  if (!mine || !home || (!mine.gold && !u.cargo)) return idle()
  if (o.phase === 'travel') {
    if (near(mine)) o.phase = 'mining'
  } else if (o.phase === 'mining') {
    if (!near(mine)) return
    const hits = miningHits(o.time)
    o.time += dt
    if (miningHits(o.time) > hits) game.onUnitEvent?.('pickaxe', u)
    if (o.time < economy.gatherTime) return
    u.cargo = Math.min(economy.capacity, mine.gold)
    mine.gold -= u.cargo
    o.phase = 'return'
    o.time = 0
  } else if (o.phase === 'return') {
    if (near(home)) o.phase = 'deposit'
  } else if (near(home) && (o.time += dt) >= economy.depositTime) {
    game.players[u.side].gold += u.cargo
    game.players[u.side].stats.mined += u.cargo
    game.effect('gold', u, '+' + u.cargo)
    u.cargo = 0
    o.phase = 'travel'
    o.time = 0
  }
}
