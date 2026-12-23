import { world, rules } from '../config/rules'
import type { Circle, Point, Unit } from './types'

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const copy = (p: Point) => ({ x: p.x, y: p.y })
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))
export const offset = (p: Point, angle: number, d: number) =>
  ({ x: p.x + Math.cos(angle) * d, y: p.y + Math.sin(angle) * d })

export function inside(p: Point, radius: number) {
  const margin = world.edge + radius
  return p.x >= margin && p.x <= world.width - margin && p.y >= margin && p.y <= world.height - margin
}

function constrain(p: Point, radius: number, obstacles: Circle[]) {
  const margin = world.edge + radius
  p.x = clamp(p.x, margin, world.width - margin)
  p.y = clamp(p.y, margin, world.height - margin)
  for (const b of obstacles) {
    const d = distance(p, b)
    if (d < radius + b.radius) {
      Object.assign(p, offset(b, Math.atan2(p.y - b.y, p.x - b.x), radius + b.radius + 0.01))
    }
  }
}

function clear(a: Point, b: Point, radius: number, obstacles: Circle[]) {
  const dx = b.x - a.x, dy = b.y - a.y
  return obstacles.every(o => {
    const t = clamp(((o.x - a.x) * dx + (o.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1)
    return (a.x + t * dx - o.x) ** 2 + (a.y + t * dy - o.y) ** 2 >= (radius + o.radius - 0.02) ** 2
  })
}

// A* sobre pontos ao redor dos obstáculos. Conexões só existem com passagem livre.
function path(start: Unit, goal: Point, obstacles: Circle[]): Point[] {
  const radius = start.radius
  if (clear(start, goal, radius, obstacles)) return [goal]
  const points = [start as Point, goal]
  for (const o of obstacles) {
    for (let i = 0; i < 12; i++) {
      const p = offset(o, i * Math.PI / 6, (o.radius + radius + 2) / Math.cos(Math.PI / 12))
      if (inside(p, radius)) points.push(p)
    }
  }
  const open = new Set([0])
  const costs = points.map(() => Infinity), estimate = costs.slice()
  costs[0] = 0
  const parent: number[] = []
  while (open.size) {
    let i = -1
    for (const k of open) if (i === -1 || estimate[k] < estimate[i]) i = k
    if (i === 1) {
      const route: Point[] = []
      for (let k = i; k !== 0; k = parent[k]) route.unshift(points[k])
      return route
    }
    open.delete(i)
    for (let j = 1; j < points.length; j++) {
      const cost = costs[i] + distance(points[i], points[j])
      const h = distance(points[j], goal)
      if (cost >= costs[j] || cost + h >= costs[1]) continue
      if (!clear(points[i], points[j], radius, obstacles)) continue
      parent[j] = i
      costs[j] = cost
      estimate[j] = cost + h
      open.add(j)
    }
  }
  return []
}

export function face(u: Unit, target: Point) {
  const x = target.x-u.x, y = target.y-u.y
  if (!x && !y) return
  // A margem evita alternar poses a cada passo em trajetórias diagonais.
  const sideways = u.facing === 'left' || u.facing === 'right'
  if (Math.abs(x) > Math.abs(y) * (sideways ? .86 : 1.16)) {
    u.facing = x > 0 ? 'right' : 'left'
  } else {
    u.facing = y > 0 ? 'down' : 'up'
  }
}

export function approach(u: Unit, target: Point, reach: number, dt: number, obstacles: Circle[]) {
  if (distance(u, target) <= reach) return true
  const angle = Math.atan2(u.y - target.y, u.x - target.x)
  let goal = copy(target)
  if (reach > 2) {
    // Se o alvo estiver encostado em um obstáculo, procure outro ângulo de aproximação.
    for (let i = 0; i < 24; i++) {
      const turn = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI / 12
      goal = offset(target, angle + turn, reach - 1)
      constrain(goal, u.radius, obstacles)
      if (distance(goal, target) <= reach) break
    }
  } else {
    constrain(goal, u.radius, obstacles)
    if (distance(u, goal) < 2) return true
  }
  if (!u.destination || distance(goal, u.destination) > 8 || !u.path.length ||
      !clear(u, u.path[0], u.radius, obstacles)) {
    u.path = path(u, goal, obstacles)
    u.destination = goal
  }
  const next = u.path[0]
  if (!next) return false
  const d = distance(u, next)
  const step = Math.min(d, u.stats.speed * dt)
  if (d > 0) {
    face(u, next)
    u.moving = true
    u.walkDistance += step
    u.x += (next.x - u.x) * step / d
    u.y += (next.y - u.y) * step / d
  }
  if (d <= step) u.path.shift()
  return false
}

export function separate(units: Unit[], obstacles: Circle[]) {
  for (let i = 0; i < units.length; i++) {
    const a = units[i]
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j]
      const d = distance(a, b)
      const overlap = a.radius + b.radius - d
      if (overlap <= 0) continue
      const push = overlap * 0.28
      const dx = d ? (a.x - b.x) / d * push : push
      const dy = d ? (a.y - b.y) / d * push : 0
      a.x += dx
      a.y += dy
      b.x -= dx
      b.y -= dy
    }
    constrain(a, a.radius, obstacles)
  }
}

export function formation(units: Unit[], goal: Point) {
  const cols = Math.ceil(Math.sqrt(units.length))
  const rows = Math.ceil(units.length / cols)
  const forward = units.reduce((sum, u) => sum + goal.x - u.x, 0) >= 0 ? 1 : -1
  const sorted = units.slice().sort((a,b) => Number(a.role === 'ranged') - Number(b.role === 'ranged'))
  return sorted.map((unit, index) => ({
    unit,
    goal: {
      x: goal.x + forward * ((rows - 1) / 2 - Math.floor(index / cols)) * rules.formationGap,
      y: goal.y + (index % cols - (cols - 1) / 2) * rules.formationGap
    }
  }))
}
