import Phaser from 'phaser'
import { factionIds, type Buildable } from '../config/factions'
import { unitArt, visualRadius } from './unitArt'
import { buildingArt } from './structures'
import { buildings, economy, rules, world, zone } from '../config/rules'
import type { Battle } from '../shared/battle'
import type { ObjectOnMap, Point, Unit } from '../game/types'
import { Terrain } from './terrain'
import { shadowKey, shadowOf } from './shadows'
import { actors, unitFrame } from './actors'
import { directionalLook, pickOffset, type DirectionalLook } from './directionalSprites'
import { distance } from '../game/movement'
import { miningContact, miningPhase } from '../game/economy'
import { Aftermath } from './aftermath'
import { damaged } from '../game/combat'

// A folha tem uma névoa translúcida no fundo. Remove só na textura
// do jogo para não projetar um quadrado na grama e na sombra.
export function prepareCastles(scene: Phaser.Scene) {
  const source = scene.textures.get('castle-source').getSourceImage() as HTMLImageElement
  const atlas = scene.textures.createCanvas('castelos',source.width,source.height)!
  const ctx = atlas.context
  ctx.drawImage(source,0,0)
  const pixels = ctx.getImageData(0,0,source.width,source.height)
  for (let i=3;i<pixels.data.length;i+=4) pixels.data[i] = (pixels.data[i]-154)*3
  ctx.putImageData(pixels,0,0)
  const size = source.height
  factionIds.forEach((_,index) => atlas.add(index,0,index*size,0,size,size))
  scene.textures.remove('castle-source')
}

type Motion = DirectionalLook & { walked: number; untilReach?: number }

export function mapArt(game: Battle, obj: ObjectOnMap, look?: Motion) {
  // O monte de ouro encolhe em três estágios: cheio, metade e quase esgotado.
  if (obj.kind === 'mine') return { key: 'ouro', index: obj.gold > economy.mineGold/2 ? 0 : obj.gold > economy.mineLow ? 1 : 2 }
  if (obj.kind === 'rock') return { key: 'arvoredo', index: obj.radius > 50 ? 7 : 8 }
  const { era, faction } = game.players[obj.side]
  if (obj.kind === 'unit') {
    const view = look?.view ?? directionalLook(obj).view
    return { key: actors(unitArt(faction,era)), index: unitFrame(obj,game.time,view,look?.untilReach,look?.walked) }
  }
  return buildingArt(era,faction,obj.type,damaged(obj))
}

const buildingScale = 2.65
const elevation = .123
// Compensa as margens da arte danificada para manter a base no mesmo lugar.
const damageLift = { main: .04, house: .02, military: .026, archery: .02, tower: 0 }
// A torre é alta e estreita: a célula é maior e a base fica perto do rodapé.
const towerScale = 4.9, towerBase = .4

export class Renderer {
  private objects = new Map<number, {
    sprite: Phaser.GameObjects.Image
    shadow: Phaser.GameObjects.Image
    look?: Motion
    era?: number
    advancedAt?: number
  }>()
  private terrain: Terrain
  private aftermath: Aftermath
  private labels: Phaser.GameObjects.Text[] = []
  private count = 0
  private ground: Phaser.GameObjects.Graphics
  private overlay: Phaser.GameObjects.Graphics
  private preview: Phaser.GameObjects.Image
  private readonly secretTree?: Phaser.GameObjects.Image

  constructor(private scene: Phaser.Scene, private match: Battle) {
    this.terrain = new Terrain(scene)
    this.aftermath = new Aftermath(scene)
    const canopy = (x: number, y: number, i: number, size = 110 + 34 * Math.sin(i*37)) => {
      const tree = scene.add.image(x,y-size*.4,'arvoredo',i%3).setDisplaySize(size,size).setDepth(y+100)
      shadowOf(scene,tree,true).setPosition(x,y)
      return tree
    }
    for (let i = 0; i <= world.width / 56; i++) {
      canopy(i*56, 36+Math.sin(i*5)*16, i)
      canopy(i*56, world.height+18+Math.sin(i)*22, i+17)
    }
    for (let i = 0; i <= world.height / 57; i++) {
      canopy(16+Math.cos(i*7)*22, i*57, i+4)
      canopy(world.width-16+Math.sin(i*4)*20, i*57, i)
    }
    for (const o of match.rocks) {
      canopy(o.x+o.radius*.45,o.y-o.radius*.22,o.id,1.95*o.radius)
      canopy(o.x-o.radius*.57,o.y+o.radius*.2,o.id+2,1.41*o.radius)
    }
    if (!match.online) {
      // Mantém a árvore atrás das unidades que cruzam a trilha.
      const { x, y } = world.centerGold
      this.secretTree = canopy(x-world.mineRadius-65,y-20,2,120).setDepth(1.5)
    }
    this.ground = scene.add.graphics().setDepth(2)
    this.overlay = scene.add.graphics().setDepth(3000)
    this.preview = scene.add.image(0,0,'vilas',0).setAlpha(.65).setDepth(2999).setVisible(false)
  }

  isSecretTree(p: Point) {
    const tree = this.secretTree
    if (!tree) return false
    const bounds = tree.getBounds()
    if (!bounds.contains(p.x,p.y)) return false
    const x = Math.floor((p.x-bounds.x)/tree.scaleX)
    const y = Math.floor((p.y-bounds.y)/tree.scaleY)
    return this.scene.textures.getPixelAlpha(x,y,tree.texture.key,tree.frame.name) > 64
  }

  private label(p: Point, text: string, color: string, dy: number, size = 14) {
    let t = this.labels[this.count++]
    if (!t) {
      t = this.scene.add.text(0,0,'',{ fontFamily: 'sans-serif', fontStyle: 'bold', stroke: '#171b1d', strokeThickness: 4 })
        .setOrigin(.5).setDepth(3100)
      this.labels.push(t)
    }
    t.setVisible(true).setPosition(p.x,p.y+dy).setFontSize(size).setColor(color).setText(text)
  }

  private sparks(x: number, y: number, progress: number, size: number) {
    if (progress < 0 || progress >= 1) return
    const spread = size * (.28 + progress)
    const g = this.overlay.lineStyle(1.5,0xffe08a,1-progress)
    g.fillStyle(0xfff6ce,1-progress).fillCircle(x,y,2.5*(1-progress))
    for (let i=0;i<5;i++) {
      const angle = .3 + i*.64
      const dx = Math.cos(angle)*spread, dy = -Math.sin(angle)*spread
      g.lineBetween(x+dx*.55,y+dy*.55,x+dx,y+dy)
    }
  }

  private worker(u: Unit, look: Motion) {
    if (u.cargo) this.overlay.fillStyle(0x713a0f).fillCircle(u.x-11,u.y-17,7)
      .fillStyle(0xffc635).fillCircle(u.x-11,u.y-17,5).fillStyle(0xffffaf).fillCircle(u.x-12,u.y-19,2)
    const o = u.order
    if (o.type === 'gather') {
      const phase = miningPhase(u)
      if (phase !== undefined) {
        const tip = pickOffset(look.view)
        this.sparks(u.x+tip.x,u.y+tip.y,(phase-miningContact)/.34,9)
      } else {
        const state = o.phase === 'deposit' ? '+' : u.cargo ? '↩' : '→'
        this.label(u,state, u.cargo ? '#ffdf6b' : '#fff', -48, 14)
      }
    }
    if (o.type === 'build' && !u.moving) this.label(u, '⚒', '#ffdf6b', -48, 15)
  }

  private lookAt(u: Unit, previous?: Motion): Motion {
    const order = u.order
    const enemy = 'target' in order ? this.match.target(order.target) : undefined
    let target: Point | undefined = enemy
    let untilReach: number | undefined
    if (enemy) {
      const gap = distance(u,enemy)-u.radius-enemy.radius-u.stats.range
      untilReach = Math.max(0,gap/u.stats.speed)
      // Perseguindo quem foge, anda normalmente e só ergue a arma no instante do golpe.
      if (u.moving && enemy.kind === 'unit' && enemy.moving && untilReach > rules.whiff) untilReach = undefined
    }
    if (!u.moving) {
      if (order.type === 'build') target = this.match.target(order.site)
      if (order.type === 'gather') {
        target = order.phase === 'deposit' ? this.match.home(u.side) :
          order.phase === 'mining' ? this.match.mines.find(m=>m.id === order.mine) : undefined
      }
    } else if (untilReach !== undefined && untilReach > .4) target = undefined
    // Suaviza o contador de passos entre os ticks sem mover a entidade.
    const delta = Math.min(.1,this.scene.game.loop.delta/1000)
    const walked = previous && u.moving
      ? Math.min(u.walkDistance,Math.max(u.walkDistance-10,previous.walked+delta*u.stats.speed))
      : u.walkDistance
    const look = directionalLook(u,previous,target)
    return {...look,walked,untilReach}
  }

  // Círculo da zona da vitória no chão. Dormindo: tracejado pálido. Desperta: cor de
  // quem domina, amarelo pulsante na disputa, e um anel que mostra a barra do dono.
  private zone() {
    const game = this.match, g = this.ground, state = game.zone
    const { x, y, radius } = zone
    const open = game.time >= zone.opensAt
    if (!open) {
      const soon = game.time >= zone.opensAt - zone.warning
      const alpha = soon ? .45 + .25 * Math.sin(game.time * 5) : .3
      g.lineStyle(3, 0xfff1c2, alpha)
      for (let i = 0; i < 48; i += 2) g.beginPath().arc(x, y, radius, i * Math.PI / 24, (i + 1) * Math.PI / 24).strokePath()
      return
    }
    const color = state.contested ? 0xffe27a : state.holder === undefined ? 0xfff1c2 :
      state.holder === game.side ? 0x86dd63 : 0xef5247
    const pulse = state.contested ? .5 + .5 * Math.sin(game.time * 8) : 1
    g.fillStyle(color, .08 + .05 * pulse).fillCircle(x, y, radius)
    g.lineStyle(4, color, .55 + .3 * pulse).strokeCircle(x, y, radius)
    if (state.holder !== undefined) {
      const share = state.control[state.holder]
      g.lineStyle(7, color, .9).beginPath()
        .arc(x, y, radius + 9, -Math.PI / 2, -Math.PI / 2 + share * Math.PI * 2).strokePath()
    }
  }

  draw(selected: Set<number>, hover: Point, placing: Buildable | undefined, debug: boolean, drag?: Point) {
    this.count = 0
    this.ground.clear()
    const g = this.overlay.clear()
    const game = this.match
    this.terrain.update(game)
    this.zone()
    const obstacles = game.obstacles
    const mirrorMatch = game.online && game.players[0].faction === game.players[1].faction
    const objects = [...obstacles,...game.units]
    for (const [id, {sprite,shadow}] of this.objects) if (!objects.some(o => o.id === id)) {
      sprite.destroy()
      shadow.destroy()
      this.objects.delete(id)
    }
    for (const obj of objects) {
      const { x, y, radius: r, id } = obj
      const unit = obj.kind === 'unit'
      const building = obj.kind === 'building'
      const sel = selected.has(id)
      let pair = this.objects.get(id)
      const look = unit ? this.lookAt(obj,pair?.look) : undefined
      const { key: sheet, index } = mapArt(game,obj,look)
      const ruined = building && damaged(obj)
      const artRadius = unit ? visualRadius(game.players[obj.side].faction,r) : r
      const tower = building && obj.type === 'tower'
      const size = artRadius * (unit ? 3.35 : tower ? towerScale : building ? buildingScale : 2.42)
      if (!pair || pair.sprite.texture.key !== sheet) {
        pair?.sprite.destroy()
        pair?.shadow.destroy()
        const sprite = this.scene.add.image(0,0,sheet,index)
        // A fumaça do quartel ultrapassa a divisória entre as linhas do atlas.
        if (building && sheet === 'vilas' && obj.type === 'military') sprite.setCrop(0,0,512,490)
        const width = building && sheet === 'danos' && obj.type === 'house' ? size*.95 : size
        sprite.setDisplaySize(width,width)
        const era = building ? game.players[obj.side].era : undefined
        const advancedAt = pair && pair.era !== era ? game.time : undefined
        pair = { sprite, shadow: shadowOf(this.scene,sprite,unit || tower), era, advancedAt }
        this.objects.set(id,pair)
      }
      pair.look = look
      const { sprite, shadow } = pair
      if ((unit || tower || obj.kind === 'mine') && Number(sprite.frame.name) !== index) {
        sprite.setFrame(index)
        shadow.setTexture(shadowKey(this.scene,sprite,unit || tower))
        // A torre continua na mesma folha ao avançar de era: só troca o quadro.
        if (tower) pair.advancedAt = game.time
      }
      const strike = unit && obj.role === 'melee' && obj.strikeFacing
      const swing = strike ? 5 * Math.max(0,1 - (obj.stats.interval - obj.cooldown)/.2) : 0
      const dx = strike === 'left' ? -swing : strike === 'right' ? swing : 0
      const dy = strike === 'up' ? -swing : strike === 'down' ? swing : 0
      const lift = building && sheet === 'danos' ? damageLift[obj.type] : 0
      sprite.setPosition(x + dx,y + dy - size * (unit ? .36 : tower ? towerBase : elevation+lift))
        .setDepth(y + 100)
        .setAlpha(building ? .45 + .55 * obj.progress : obj.kind === 'mine' && !obj.gold ? .45 : 1)
      const shadowAlpha = unit ? .74 : .41
      shadow.setPosition(x + dx,y + dy + artRadius*(unit ? .26 : .18)).setAlpha(shadowAlpha*sprite.alpha)
      if (building && ruined) {
        this.aftermath.smolder(sprite,index,game.time+id)
        if (obj.damagedAt !== undefined) {
          const p = (game.time-obj.damagedAt)/.55
          if (p<1) this.aftermath.dust(x,y,r*.72,p,sprite.depth+.3)
        }
      }
      if (pair.advancedAt !== undefined) {
        const p = (game.time-pair.advancedAt)/.9
        if (p<1) this.aftermath.advance(sprite,p)
        else pair.advancedAt = undefined
      }
      for (let i=0;i<5;i++) {
        const w = artRadius*((unit ? 1.7 : 2.3) - i*.16)
        this.ground.fillStyle(0x211b10,.1).fillEllipse(x,y+artRadius*.23,w,w*.49)
      }
      if (sel) this.ground.lineStyle(2,0xe3ffad).strokeEllipse(x,y+r*.22,r*2.77,r*1.85)
      // Ponto de encontro do prédio selecionado: trilha pontilhada e bandeira.
      if (sel && building && obj.side === game.side && obj.rally) {
        const p = obj.rally, steps = Math.max(1, Math.floor(distance(obj,p)/14))
        g.fillStyle(0xfff1c2,.75)
        for (let i=1;i<steps;i++) g.fillCircle(x+(p.x-x)*i/steps, y+(p.y-y)*i/steps, 1.8)
        g.lineStyle(2,0x3a2a17).lineBetween(p.x,p.y,p.x,p.y-26)
          .fillStyle(Phaser.Display.Color.HexStringToColor(game.faction(obj.side).color).color).fillTriangle(p.x,p.y-26,p.x+16,p.y-21,p.x,p.y-15)
          .fillStyle(0x211b10,.35).fillEllipse(p.x,p.y,12,5)
      }
      // Barra de vida só para quem está selecionado, ferido ou em obra.
      // Em duelos da mesma facção, a cor da barra continua identificando os lados.
      if ('hp' in obj && (sel || obj.hp < obj.maxHp - .01 || (building && obj.progress < 1) || (unit && mirrorMatch))) {
        const w = unit ? 28 : r * 1.29, h = unit ? 3 : 4
        const top = y - size * (unit ? .93 : tower ? .8 : .68) - 3
        g.fillStyle(0x131716,.86).fillRoundedRect(x-w/2-1.5,top-1.5,w+3,h+3,2)
          .fillStyle(obj.side !== game.side ? 0xef5247 : 0x86dd63).fillRect(x-w/2,top,w*obj.hp/obj.maxHp,h)
        if (building && obj.progress < 1) this.label(obj,Math.floor(obj.progress*100)+'%','#ffe8a1',10)
      }
      if (unit && look) {
        this.worker(obj,look)
        const behind = obstacles.some(o => o.y > y &&
          ((x-o.x)/(.86*o.radius))**2 + ((y-o.y)/(1.48*o.radius))**2 < 1)
        if (behind) {
          g.fillStyle(0x191810,.85).fillCircle(x,y-9,5)
            .fillStyle(obj.side !== game.side ? 0xef5247 : 0xbeef87).fillCircle(x,y-9,3)
        }
      }
      if (obj.kind === 'mine') this.label(obj, obj.gold ? obj.gold.toLocaleString('pt-BR') : 'Esgotada','#ffda63', -r*1.7)
      if (debug) {
        g.lineStyle(1,0xffffff,.8).strokeCircle(x,y,r)
        if (unit && obj.role !== 'worker') {
          g.lineStyle(1,0xfabb44).strokeCircle(x,y,r+obj.stats.range)
          g.lineStyle(1,0x94d5ff,.6).strokeCircle(x,y,rules.detection)
        }
      }
    }
    for (const e of game.effects) {
      const p = e.age/e.duration
      if (e.type === 'death') {
        this.aftermath.body(e,game.players[e.side],this.ground)
        continue
      }
      if (e.type === 'collapse') {
        this.aftermath.dust(e.x,e.y,e.radius,p,e.y+100)
        continue
      }
      const orc = e.side !== undefined && game.players[e.side].faction === 'orcs'
      if (e.type === 'gold') this.label(e,e.text!,'#ffdc49',-30-p*40,17)
      else if (e.type === 'shot' && e.end) {
        // Voo em arco: sobe proporcional à distância e a ponta segue a curva.
        const y = e.y - (orc ? 20 : 23)
        const dx = e.end.x-e.x, dy = e.end.y-12-y
        const distance = Math.hypot(dx,dy)
        const start = Math.min(.4,14 / distance)
        const t = start + (1-start)*Math.min(1,p*1.08)
        const lift = Math.min(46, distance*.16)
        const x = e.x+dx*t, arc = y+dy*t - 4*lift*t*(1-t)
        const angle = Math.atan2(dy - 4*lift*(1-2*t), dx)
        // Sombra no chão, sem a altura do arco: mostra que a flecha está no ar.
        this.ground.fillStyle(0x10140c,.28).fillEllipse(x-Math.cos(Math.atan2(dy,dx))*12, y+dy*t+18, 20, 4)
        this.aftermath.arrow(x, arc, angle, 30)
      } else if (e.type === 'hit' && e.end) {
        const dx = e.end.x-e.x, dy = e.end.y-e.y
        const reach = Math.min(.65,24/Math.hypot(dx,dy))
        this.sparks(e.x+dx*reach,e.y+dy*reach-(orc ? 15 : 18),p*2,13)
      } else g.lineStyle(3,e.type === 'move' ? 0xcdff75 : 0xffdf76,1-p).strokeCircle(e.x,e.y,8+p*28)
    }
    this.aftermath.finish()
    this.preview.setVisible(!!placing)
    if (placing) {
      const color = game.validSite(hover,placing) ? 0x71ff88 : 0xff514d
      const radius = buildings[placing].radius
      const size = radius*(placing === 'tower' ? towerScale : buildingScale)
      const { era, faction } = game.players[game.side]
      const art = buildingArt(era,faction,placing)
      this.preview.setCrop().setTexture(art.key,art.index).setDisplaySize(size,size)
      if (art.key === 'vilas' && placing === 'military') this.preview.setCrop(0,0,512,490)
      this.preview.setPosition(hover.x,hover.y-this.preview.displayHeight*(placing === 'tower' ? towerBase : elevation))
      if (placing === 'tower') g.lineStyle(1.5,0xfff1c2,.5).strokeCircle(hover.x,hover.y,buildings.tower.range)
      g.fillStyle(color,.25).fillCircle(hover.x,hover.y,radius)
        .lineStyle(3,color).strokeCircle(hover.x,hover.y,radius)
    }
    if (drag) {
      const w = hover.x - drag.x, h = hover.y - drag.y
      g.fillStyle(0xb2fb88,.15).fillRect(drag.x,drag.y,w,h)
        .lineStyle(1.5,0xdcffb0).strokeRect(drag.x,drag.y,w,h)
    }
    for (const t of this.labels.slice(this.count)) t.setVisible(false)
  }
}
