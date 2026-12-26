import type { Match } from '../src/game/match'
import { BuildingState, MineState, RockState, UnitState, type GameState } from '../src/shared/state'

// Reutilizar as instâncias mantém a identidade no Schema e envia só as diferenças.
export function sync(state: GameState, game: Match) {
  state.zone0 = game.zone.control[0]
  state.zone1 = game.zone.control[1]
  state.zoneHolder = game.zone.holder ?? -1
  state.zoneContested = game.zone.contested
  for (const p of state.players.values()) {
    const player = game.players[p.side as 0|1]
    p.gold = player.gold
    p.era = player.era
    p.advancingUntil = player.advancingUntil ?? 0
    const s = player.stats
    p.trainedWorkers = s.trained.worker
    p.trainedMelee = s.trained.melee
    p.trainedRanged = s.trained.ranged
    p.mined = s.mined
    p.lost = s.lost
    p.built = s.built
    p.razed = s.razed
  }
  for (const r of game.rocks) {
    const key = String(r.id)
    if (!state.rocks.has(key)) state.rocks.set(key,new RockState({id:r.id,x:r.x,y:r.y,radius:r.radius}))
  }
  for (const m of game.mines) {
    const key = String(m.id)
    let mine = state.mines.get(key)
    if (!mine) {
      mine = new MineState({gold:m.gold,id:m.id,x:m.x,y:m.y,radius:m.radius})
      state.mines.set(key,mine)
    }
    mine.gold = m.gold
  }
  for (const b of game.buildings) {
    const key = String(b.id)
    let site = state.buildings.get(key)
    if (!site) {
      site = Object.assign(new BuildingState(),{ id:b.id, side:b.side, type:b.type, x:b.x, y:b.y, radius:b.radius })
      state.buildings.set(key,site)
    }
    site.hp = b.hp
    site.maxHp = b.maxHp
    site.progress = b.progress
    site.damagedAt = b.damagedAt ?? -1
    site.elapsed = b.queue[0]?.elapsed ?? 0
    site.rallyX = b.rally?.x ?? -1
    site.rallyY = b.rally?.y ?? -1
    while (site.queue.length > b.queue.length) site.queue.pop()
    while (site.queue.length < b.queue.length) site.queue.push(b.queue[site.queue.length].role)
  }
  for (const key of state.buildings.keys()) {
    if (!game.buildings.some(b => b.id === Number(key))) state.buildings.delete(key)
  }
  for (const u of game.units) {
    const key = String(u.id)
    let unit = state.units.get(key)
    if (!unit) {
      unit = Object.assign(new UnitState(),{ id:u.id, side:u.side, role:u.role, radius:u.radius })
      state.units.set(key,unit)
    }
    const order = u.order
    unit.x = u.x
    unit.y = u.y
    unit.hp = u.hp
    unit.maxHp = u.maxHp
    unit.cargo = u.cargo
    unit.facing = u.facing
    unit.strikeFacing = u.strikeFacing ?? ''
    unit.cooldown = u.cooldown
    unit.walkDistance = u.walkDistance
    unit.moving = u.moving
    unit.order = order.type
    unit.target = 'target' in order ? order.target : order.type === 'build' ? order.site : order.type === 'gather' ? order.mine : 0
    unit.goalX = order.type === 'move' ? order.goal.x : 0
    unit.goalY = order.type === 'move' ? order.goal.y : 0
    unit.gatherPhase = order.type === 'gather' ? order.phase : ''
    // Construção e conserto reaproveitam o relógio do golpe para a animação.
    unit.gatherTime = order.type === 'gather' || order.type === 'build' ? order.time : 0
  }
  const live = new Set(game.units.map(u=>String(u.id)))
  for (const key of state.units.keys()) if (!live.has(key)) state.units.delete(key)
}
