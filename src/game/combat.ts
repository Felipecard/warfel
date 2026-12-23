import { rules } from '../config/rules'
import type { Match } from './match'
import { approach, copy, distance, face } from './movement'
import type { Building, Obstacle, Target, Unit } from './types'

export function damaged(b: Building) {
  return b.progress >= 1 && b.hp > 0 && b.hp <= b.maxHp / 2
}

function nearby(game: Match, u: Unit) {
  let best: Target | undefined
  let closest = rules.detection
  for (const t of [...game.units, ...game.buildings]) {
    if (t.side === u.side || t.hp <= 0) continue
    const d = distance(u, t) - t.radius
    if (d < closest) {
      closest = d
      best = t
    }
  }
  return best
}

export function fight(game: Match, u: Unit, dt: number, obstacles: Obstacle[]) {
  const o = u.order
  let enemy: Target | undefined
  if (o.type === 'raid') {
    enemy = nearby(game, u) ?? game.target(o.target)
  } else if (o.type === 'attack') {
    enemy = game.target(o.target)
    if (o.origin && enemy && distance(enemy, o.origin) > rules.chase) enemy = undefined
  } else {
    enemy = nearby(game, u)
    if (!enemy) return
    game.order(u, { type: 'attack', target: enemy.id, origin: copy(u) })
  }
  if (!enemy || enemy.hp <= 0) return game.order(u, { type: 'idle' })
  const reach = u.radius + enemy.radius + u.stats.range
  if (!approach(u, enemy, reach, dt, obstacles)) return
  face(u, enemy)
  if (u.cooldown > 0) return
  u.strikeFacing = u.facing
  u.cooldown = u.stats.interval
  enemy.hp -= u.stats.damage
  game.effect(u.role === 'ranged' ? 'shot' : 'hit', u, undefined, enemy)
  game.onUnitEvent?.('attack', u)
}
