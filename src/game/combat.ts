import { buildings, rules } from '../config/rules'
import { upgraded } from '../config/eras'
import type { Match } from './match'
import { approach, copy, distance, face } from './movement'
import type { Building, Obstacle, Order, Target, Unit } from './types'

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

// Altura da plataforma da torre, de onde a flecha sai.
export const towerTop = 52

// A torre pronta atira no inimigo mais próximo ao alcance, dando prioridade a soldados.
export function guard(game: Match, b: Building, dt: number) {
  if (b.type !== 'tower' || b.progress < 1 || b.hp <= 0) return
  b.cooldown = Math.max(0, (b.cooldown ?? 0) - dt)
  if (b.cooldown > 0) return
  const { range, interval, damage } = buildings.tower
  let best: Unit | undefined, score = Infinity
  for (const u of game.units) {
    if (u.side === b.side || u.hp <= 0) continue
    const d = distance(u, b) - u.radius
    if (d > range) continue
    const s = d + (u.role === 'worker' ? range : 0)
    if (s < score) { score = s; best = u }
  }
  if (!best) return
  b.cooldown = interval
  best.hp -= upgraded(damage, game.players[b.side].era)
  game.effect('shot', { x: b.x, y: b.y - towerTop, side: b.side }, undefined, best)
  game.onSound?.({ event: 'attack', side: b.side, role: 'ranged' })
}

// Operários revidam sozinhos e depois voltam ao que estavam fazendo.
// Uma ordem de movimento do jogador tem prioridade sobre o revide.
function retaliate(game: Match, worker: Unit, attacker: Unit) {
  const o = worker.order
  if (o.type === 'move' || o.type === 'attack' || worker.hp <= 0) return
  game.order(worker, { type: 'attack', target: attacker.id, origin: copy(worker), resume: o.type === 'idle' ? undefined : o })
}

export const afterFight = (o: Order): Order => o.type === 'attack' && o.resume ? o.resume : { type: 'idle' }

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
  if (!enemy || enemy.hp <= 0) return game.order(u, afterFight(o))
  const reach = u.radius + enemy.radius + u.stats.range
  // Durante o golpe, acertando ou não, o atacante espera a lâmina descer.
  if (u.strikeFacing && u.stats.interval - u.cooldown < rules.swing) return
  if (!approach(u, enemy, reach, dt, obstacles)) {
    // O alvo fugiu por pouco: o golpe sai no ar, sem dano, e a perseguição continua.
    const gap = distance(u, enemy) - reach
    const fleeing = enemy.kind === 'unit' && enemy.moving
    if (fleeing && u.role !== 'ranged' && u.cooldown <= 0 && gap < rules.whiff * u.stats.speed) {
      face(u, enemy)
      u.moving = false
      u.strikeFacing = u.facing
      u.cooldown = u.stats.interval
      game.onUnitEvent?.('attack', u)
    }
    return
  }
  face(u, enemy)
  if (u.cooldown > 0) return
  u.strikeFacing = u.facing
  u.cooldown = u.stats.interval
  enemy.hp -= u.stats.damage
  if (enemy.kind === 'unit' && enemy.role === 'worker') retaliate(game, enemy, u)
  game.effect(u.role === 'ranged' ? 'shot' : 'hit', u, undefined, enemy)
  game.onUnitEvent?.('attack', u)
}
