import { trainingSites } from '../config/factions'
import { ai, buildings, rules, world } from '../config/rules'
import type { Match } from './match'
import { distance, offset } from './movement'
import type { Point } from './types'

// Começa atrás do castelo, deixando a frente livre para a saída das tropas.
function houseSite(game: Match, home: Point) {
  const spacing = buildings.house.radius*2 + rules.houseGap + 4
  const first = buildings.main.radius + buildings.house.radius + rules.houseGap + 10
  for (let radius = first; radius < world.width; radius += spacing) {
    const count = Math.floor(2*Math.PI*radius/spacing)
    for (let i=0; i<count; i++) {
      const p = offset(home,2*Math.PI*i/count,radius)
      if (game.validSite(p,'house')) return p
    }
  }
}

export class EnemyAI {
  private timer = 0
  waves = 0
  state = 'Coletando'

  step(game: Match, dt: number) {
    this.timer -= dt
    if (this.timer > 0) return
    this.timer = ai.thinkTime
    const home = game.home(1), target = game.home(0)
    if (!home || !target) return
    const workers = game.units.filter(u => u.side === 1 && u.role === 'worker')
    const army = game.units.filter(u => u.side === 1 && u.role !== 'worker' && u.order.type !== 'raid')
    if (workers.length < ai.workers && !home.queue.length) game.enqueue(home, 'worker')

    const training = game.buildings.filter(b => b.side === 1 && (b.type === 'military' || b.type === 'archery'))
    const available = () => workers.find(w => w.order.type !== 'build' && !w.cargo)
    const housing = game.buildings.find(b => b.side === 1 && b.type === 'house' && b.progress < 1)
    const builder = available()
    if (builder && housing) {
      if (!workers.some(w => w.order.type === 'build' && w.order.site === housing.id)) {
        game.order(builder, { type: 'build', site: housing.id })
      }
    } else if (builder && game.population(1).free <= 1 && game.players[1].gold >= buildings.house.cost) {
      const position = houseSite(game,home)
      if (position) game.build(builder,position,'house')
    }
    for (const type of trainingSites) {
      const site = training.find(b => b.type === type)
      const builder = available()
      if (!builder || game.time < ai.buildAfter) break
      if (!site) {
        const center = ai.sites[type]
        const sites = [center, ...Array.from({ length: 12 }, (_, i) => offset(center, i * Math.PI / 6, 170))]
        const position = sites.find(p => game.validSite(p,type))
        if (position) game.build(builder,position,type)
      } else if (site.progress < 1 && !workers.some(w => w.order.type === 'build' && w.order.site === site.id)) {
        game.order(builder, { type: 'build', site: site.id })
      }
    }
    const mine = game.mines.filter(m => m.gold).sort((a,b) => distance(a,home) - distance(b,home))[0]
    const idle = workers.filter(w => w.order.type === 'idle')
    if (mine && idle.length) game.command(idle, mine, mine)

    this.state = housing ? 'Construindo casa' : !training.length ? 'Coletando' :
      training.some(b => b.progress < 1) ? 'Construindo' : 'Reunindo tropas'
    const melee = army.filter(u => u.role === 'melee').length
    const ranged = army.length - melee
    const ready = melee >= ai.wave.melee && ranged >= ai.wave.ranged
    if (ready) {
      for (const u of army) game.order(u, { type: 'raid', target: target.id })
      this.waves++
    }
    // Depois de cada ofensiva, poupa para a próxima era. A defesa
    // e a reconstrução continuam prioritárias se a base estiver sob ataque.
    const player = game.players[1]
    const danger = game.units.some(u => u.side === 0 && u.role !== 'worker' && distance(u,home) < 380)
    if (this.waves >= player.era && player.era < 3 && player.advancingUntil === undefined &&
        !danger && mine && workers.length >= ai.workers) {
      if (!game.advanceEra(home)) {
        this.state = 'Poupando para a próxima era'
        return
      }
    }
    for (const type of trainingSites) {
      const site = training.find(b => b.type === type)
      const role = buildings[type].trains
      if (site?.progress === 1 && !site.queue.length && (ready || (role === 'melee' ? melee : ranged) < ai.wave[role])) {
        game.enqueue(site,role)
      }
    }
    if (game.units.some(u => u.order.type === 'raid')) this.state = 'Atacando'
  }
}
