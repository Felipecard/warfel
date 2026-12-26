import { trainingSites } from '../config/factions'
import { ai, buildings, difficulties, rules, world, zone, type Difficulty } from '../config/rules'
import type { Match } from './match'
import { distance, offset } from './movement'
import type { Point, Unit } from './types'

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

// Quantas tropas de cada tipo a próxima onda leva. Contra muitos arqueiros a IA
// prefere infantaria, que os alcança; contra muita infantaria, prefere arqueiros.
function composition(game: Match, size: number, adapt: boolean) {
  let share = 3/7
  if (adapt) {
    const army = game.units.filter(u => u.side === 0 && u.role !== 'worker')
    const melee = army.filter(u => u.role === 'melee').length
    if (army.length >= 2) share = .2 + .6 * melee / army.length
  }
  const ranged = Math.round(size * share)
  return { melee: size - ranged, ranged }
}

export class EnemyAI {
  private timer = 0
  private readonly level
  waves = 0
  state = 'Coletando'

  constructor(readonly difficulty: Difficulty = 'normal') {
    this.level = difficulties[difficulty]
  }

  // Envia operários livres ou da mina de casa à mina do centro até a cota do nível.
  private contestCenter(game: Match, workers: Unit[]) {
    const center = game.mines.find(m => m.x === world.centerGold.x && m.y === world.centerGold.y)
    if (!center?.gold || workers.length < 5) return
    const there = workers.filter(w => w.order.type === 'gather' && w.order.mine === center.id).length
    const spare = workers.find(w => !w.cargo && (w.order.type === 'idle' ||
      (w.order.type === 'gather' && w.order.mine !== center.id)))
    if (there < this.level.center && spare) game.command([spare], center, center)
  }

  // Ataca quem estiver disputando a zona; sem disputa, espalha as tropas dentro dela.
  // Se o jogador domina o centro, quem estava atacando a base volta.
  private holdZone(game: Match, army: Unit[]) {
    const contenders = game.units.filter(u => u.side === 0 && u.role !== 'worker' && distance(u, zone) <= zone.radius + 40)
    const raiders = game.units.filter(u => u.side === 1 && u.order.type === 'raid')
    const troops = contenders.length || game.zone.holder === 0 ? [...army, ...raiders] : army
    for (const u of troops) {
      if (contenders.length) {
        if (u.order.type === 'attack') continue
        const closest = contenders.reduce((a,b) => distance(a,u) < distance(b,u) ? a : b)
        game.order(u, { type: 'attack', target: closest.id })
      } else if (u.order.type === 'raid' || (u.order.type === 'idle' && distance(u, zone) > zone.radius * .6)) {
        const angle = u.id * 2.4, spread = zone.radius * (.2 + (u.id % 4) * .1)
        game.order(u, { type: 'move', goal: { x: zone.x + Math.cos(angle) * spread, y: zone.y + Math.sin(angle) * spread } })
      }
    }
  }

  step(game: Match, dt: number) {
    this.timer -= dt
    if (this.timer > 0) return
    const level = this.level
    this.timer = level.thinkTime
    const home = game.home(1), target = game.home(0)
    if (!home || !target) return
    const workers = game.units.filter(u => u.side === 1 && u.role === 'worker')
    const army = game.units.filter(u => u.side === 1 && u.role !== 'worker' && u.order.type !== 'raid')
    if (workers.length < level.workers && !home.queue.length) game.enqueue(home, 'worker')

    const training = game.buildings.filter(b => b.side === 1 && (b.type === 'military' || b.type === 'archery'))
    const available = () => workers.find(w => w.order.type !== 'build' && !w.cargo)
    const housing = game.buildings.find(b => b.side === 1 && b.type === 'house' && b.progress < 1)
    const builder = available()
    if (builder && housing) {
      if (!workers.some(w => w.order.type === 'build' && w.order.site === housing.id)) {
        game.order(builder, { type: 'build', site: housing.id, time: 0 })
      }
    } else if (builder && game.population(1).free <= 1 && game.players[1].gold >= buildings.house.cost) {
      const position = houseSite(game,home)
      if (position) game.build(builder,position,'house')
    }
    for (const type of trainingSites) {
      const site = training.find(b => b.type === type)
      const builder = available()
      if (!builder || game.time < level.buildAfter) break
      if (!site) {
        const center = ai.sites[type]
        const sites = [center, ...Array.from({ length: 12 }, (_, i) => offset(center, i * Math.PI / 6, 170))]
        const position = sites.find(p => game.validSite(p,type))
        if (position) game.build(builder,position,type)
      } else if (site.progress < 1 && !workers.some(w => w.order.type === 'build' && w.order.site === site.id)) {
        game.order(builder, { type: 'build', site: site.id, time: 0 })
      }
    }
    // Com os dois prédios de treino prontos, ergue as torres da frente uma de cada vez.
    const towers = game.buildings.filter(b => b.side === 1 && b.type === 'tower')
    const rising = towers.find(t => t.progress < 1)
    const mason = available()
    if (rising && mason && !workers.some(w => w.order.type === 'build' && w.order.site === rising.id)) {
      game.order(mason, { type: 'build', site: rising.id, time: 0 })
    } else if (!rising && mason && towers.length < level.towers && training.length === trainingSites.length &&
        training.every(b => b.progress >= 1) && game.players[1].gold >= buildings.tower.cost + 100) {
      const center = ai.towers[towers.length]
      const sites = [center, ...Array.from({ length: 12 }, (_, i) => offset(center, i * Math.PI / 6, 80))]
      const position = sites.find(p => game.validSite(p,'tower'))
      if (position) game.build(mason,position,'tower')
    }
    // Um operário por vez conserta o prédio mais danificado, longe de combate.
    const repairing = workers.some(w => {
      const site = w.order.type === 'build' && game.buildings.find(b => b.id === (w.order as { site: number }).site)
      return site && site.progress >= 1
    })
    const enemies = game.units.filter(u => u.side === 0 && u.role !== 'worker')
    const damaged = game.buildings
      .filter(b => b.side === 1 && b.progress >= 1 && b.hp < b.maxHp &&
        !enemies.some(u => distance(u,b) < b.radius + ai.repairSafety))
      .sort((a,b) => a.hp/a.maxHp - b.hp/b.maxHp)[0]
    const repairer = available()
    if (!repairing && damaged && repairer) game.order(repairer, { type: 'build', site: damaged.id, time: 0 })

    const mine = game.mines.filter(m => m.gold).sort((a,b) => distance(a,home) - distance(b,home))[0]
    const idle = workers.filter(w => w.order.type === 'idle')
    if (mine && idle.length) game.command(idle, mine, mine)
    if (level.center) this.contestCenter(game, workers)

    this.state = housing ? 'Construindo casa' : !training.length ? 'Coletando' :
      training.some(b => b.progress < 1) ? 'Construindo' : 'Reunindo tropas'
    const melee = army.filter(u => u.role === 'melee').length
    const ranged = army.length - melee
    const wave = composition(game, Math.min(level.maxWave, level.wave + level.growth*this.waves), level.adapt)
    const ready = melee >= wave.melee && ranged >= wave.ranged && game.time >= level.firstWave
    const invaders = game.units.filter(u => u.side === 0 && u.role !== 'worker' && distance(u,home) < ai.danger)
    // Pouco antes da zona despertar, o exército para de atacar a base e passa a segurar o centro.
    const late = game.time >= zone.opensAt - ai.zoneLead
    if (late && !(invaders.length && level.adapt)) {
      this.holdZone(game, army)
      this.state = 'Segurando a zona'
    } else if (ready) {
      for (const u of army) game.order(u, { type: 'raid', target: target.id })
      this.waves++
    } else if (invaders.length && level.adapt) {
      // Base invadida: o exército reunido volta para defender.
      for (const u of army) if (u.order.type !== 'attack') {
        const closest = invaders.reduce((a,b) => distance(a,u) < distance(b,u) ? a : b)
        game.order(u, { type: 'attack', target: closest.id })
      }
    } else if (level.guard) {
      // Entre as ondas, as tropas vigiam a mina do centro.
      for (const u of army) if (u.order.type === 'idle' && distance(u, ai.guard) > 90) {
        game.order(u, { type: 'move', goal: { x: ai.guard.x + (u.id % 5 - 2) * 26, y: ai.guard.y + (u.id % 3 - 1) * 30 } })
      }
    }
    // Depois de cada ofensiva, poupa para a próxima era. A defesa
    // e a reconstrução continuam prioritárias se a base estiver sob ataque.
    const player = game.players[1]
    if (this.waves >= player.era && player.era < 3 && player.advancingUntil === undefined &&
        !invaders.length && mine && workers.length >= level.workers) {
      if (!game.advanceEra(home)) {
        this.state = 'Poupando para a próxima era'
        return
      }
    }
    for (const type of trainingSites) {
      const site = training.find(b => b.type === type)
      const role = buildings[type].trains
      if (site?.progress === 1 && !site.queue.length && (ready || (role === 'melee' ? melee : ranged) < wave[role])) {
        game.enqueue(site,role)
      }
    }
    if (!late && game.units.some(u => u.order.type === 'raid')) this.state = 'Atacando'
  }
}
