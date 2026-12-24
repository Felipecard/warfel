import { factions, buildable, type Role, type Buildable } from '../config/factions'
import { buildings, world } from '../config/rules'
import { eras, nextEra } from '../config/eras'
import type { Battle } from '../shared/battle'
import type { Building, ObjectOnMap, Unit } from '../game/types'
import { mapArt } from '../view/renderer'
import { buildingArt } from '../view/structures'
import { portrait } from '../view/actors'
import { icon } from './icons'

export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const isUnit = (o: ObjectOnMap): o is Unit => o.kind === 'unit'

const states = { travel: 'Indo à mina', mining: 'Minerando', return: 'Voltando à base', deposit: 'Depositando' }
function status(u: Unit) {
  const o = u.order
  if (o.type === 'gather') return states[o.phase]
  if (o.type === 'build') return u.moving ? 'Indo à obra' : 'Construindo'
  return { idle: 'Aguardando', move: 'Em movimento', attack: 'Em combate', raid: 'Atacando' }[o.type]
}

function cost(gold: number, time: number) {
  return `<small>${icon('coin')} ${gold} ${icon('time')} ${time}s</small>`
}

export class Hud {
  selected = new Set<number>()
  mode: 'normal' | 'build' | Buildable = 'normal'
  debug = false
  private messageUntil = 0
  private key = ''
  private currentEra = 1
  private ctx = el<HTMLCanvasElement>('map').getContext('2d')!

  constructor(private game: Battle, pause: () => void, private textures: Phaser.Textures.TextureManager) {
    const own = game.faction(game.side), enemy = game.faction(game.opponent)
    const left = game.online ? game.faction(0) : own
    const right = game.online ? game.faction(1) : enemy
    const label = (side: number) => game.online ? 'P'+(side+1)+(game.side === side ? ' (você) · ' : ' · ') : ''
    el('top').innerHTML = `<div class="gold">${icon('coin')}<b id="gold"></b> Ouro
      <span class="population">${icon('population')}<b id="population"></b><small id="reserved"></small></span>
      <b id="era"></b></div>
      <div class="vs"><span style="color:${left.color}">${label(0)}${left.name}</span>
      ${icon('swords')}<span style="color:${right.color}">${label(1)}${right.name}</span> <time id="timer"></time></div>
      <button id="pause" title="Menu e controles (Esc)">${icon('pause')}</button>`
    el('pause').onclick = pause
    el('panel').onclick = event => {
      const button = (event.target as HTMLElement).closest('button')
      if (!button) return
      const action = button.dataset.action
      if (action === 'build' || action === 'normal') this.mode = action
      else if (action === 'military' || action === 'archery' || action === 'house') {
        if (game.players[game.side].gold < buildings[action].cost) return this.toast('Ouro insuficiente.')
        this.mode = action
      } else {
        const b = this.selection[0]
        if (b?.kind !== 'building' || b.side !== game.side) return
        if (action === 'advance') {
          const player = game.players[game.side]
          const next = nextEra(player.era)
          if (!next || player.advancingUntil !== undefined) return
          if (player.gold < next.cost) return this.toast('Ouro insuficiente. Faltam ' + (next.cost-player.gold) + ' de ouro.')
          if (game.advanceEra(b)) this.update()
        } else if (!game.enqueue(b, action as Role)) {
          this.toast(game.population(game.side).free ? 'Ouro insuficiente.' : 'Sem vagas. Construa uma casa com um operário.')
        }
      }
    }
    this.update()
  }

  get selection() { return this.game.objects.filter(o => this.selected.has(o.id)) }
  get units() { return this.selection.filter(isUnit).filter(u => u.side === this.game.side) }
  get builder() { return this.units.find(u => u.role === 'worker') }
  get placing() { return this.mode === 'normal' || this.mode === 'build' ? undefined : this.mode }

  toast(message: string) {
    this.messageUntil = this.game.time + 2.2
    el('toast').textContent = message
  }

  private advancePanel() {
    const player = this.game.players[this.game.side]
    const next = nextEra(player.era)
    if (!next) return '<div class="era-card final">' + icon('check') + ' Era máxima</div>'
    const preview = '<canvas id="next-home" width="144" height="144"></canvas>'
    if (player.advancingUntil !== undefined) {
      return `<div class="era-card">${preview}<div><b>${next.title} · ${next.name}</b>
        <progress id="era-progress" max="${next.time}" aria-label="Avanço de era"></progress>
        <span id="remaining"></span></div></div>`
    }
    return `<button class="era-card" data-action="advance"
      title="Aumenta a vida dos prédios e a vida e o dano das tropas. Bônus total sobre a Era I.">
      ${preview}<div>Avançar para a ${next.title} · ${next.name}
      <span>+${next.bonus}% de vida e dano sobre a Era I</span>${cost(next.cost,next.time)}</div></button>`
  }

  private actions(b: Building) {
    if (b.progress < 1) {
      return `<p>Construção · <b id="progress"></b><br>Use o botão direito com um operário para retomar a obra.</p>`
    }
    const role = buildings[b.type].trains
    if (!role) return `<p>Esta casa aumenta o limite da população em ${buildings.house.housing} habitantes.</p>`
    const units = this.game.faction(this.game.side).units
    const stats = units[role]
    return `<div class="queue">
      <b id="queue-status">Fila de produção</b>
      <span>${b.queue.map(item => units[item.role].name).join(' › ') || 'Vazia'}</span>
      ${b.queue.length ? '<progress max="1"></progress>' : ''}
      </div><button data-action="${role}">Criar ${stats.name} ${cost(stats.cost,stats.time)}</button>
      ${b.type === 'main' ? this.advancePanel() : ''}`
  }

  private renderPanel(selection: ObjectOnMap[]) {
    const obj = selection[0]
    const own = this.game.faction(this.game.side)
    if (!obj) {
      const tip = this.game.players[this.game.side].era < 3 ? 'Selecione o centro da cidade para avançar de era.'
        : 'Selecione suas tropas e ataque com o botão direito.'
      return `<div class="details"><h3>Destrua o centro da cidade inimigo</h3>
        <p>Envie operários à mina com o botão direito. ${tip}</p></div>`
    }
    const enemy = 'side' in obj && obj.side !== this.game.side
    const many = selection.length > 1
    const name = many ? selection.length + ' unidades' :
      obj.kind === 'mine' ? 'Mina de ouro' : obj.kind === 'unit' ? obj.stats.name :
      obj.kind === 'building' ? (obj.type === 'main' && this.game.players[obj.side].era < 3
        ? 'Centro da Cidade' : this.game.faction(obj.side).buildings[obj.type]) : 'Floresta'
    const info = `<canvas class="thumb" id="portrait" width="160" height="160"></canvas>
      <div class="details"><h3>${name}${enemy ? ' · Inimigo' : ''}</h3><p id="stats"></p></div>`
    if (enemy) return info
    if (obj.kind === 'building') return info + this.actions(obj)
    if (this.builder) {
      if (this.placing) return info + `<p>${own.buildings[this.placing]}<br>Botão esquerdo para construir na área verde. Direito para cancelar.</p><button data-action="normal">Cancelar</button>`
      if (this.mode === 'build') return info + buildable.map(type => {
        const site = buildings[type]
        const benefit = site.trains ? own.units[site.trains].name : '+' + site.housing + ' habitantes'
        return `<button data-action="${type}">${own.buildings[type]}<span>${benefit}</span>
          ${cost(site.cost,site.time)}</button>`
      }).join('') + '<button data-action="normal">Voltar</button>'
      const hint = this.units.some(u => u.role !== 'worker')
        ? 'Botão direito no inimigo para atacar com os soldados.'
        : 'Botão direito na mina para coletar ouro.'
      return info + `<p>Botão direito no chão para mover.<br>${hint}</p><button data-action="build">Construir</button>`
    }
    return info + (obj.kind === 'unit' ? '<p>Botão direito no chão para mover ou em um inimigo para atacar.</p>' : '')
  }

  private drawPortrait(id: string, art: {key: string; index: number}) {
    const f = this.textures.getFrame(art.key,art.index)
    const canvas = el<HTMLCanvasElement>(id)
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(f.source.image as HTMLCanvasElement,
      f.cutX,f.cutY,f.cutWidth,f.cutHeight,0,0,canvas.width,canvas.height)
  }

  update() {
    const game = this.game
    const selection = this.selection
    if (selection.length !== this.selected.size) this.selected = new Set(selection.map(o => o.id))
    if (!this.builder) this.mode = 'normal'
    const obj = selection[0]
    const b = obj?.kind === 'building' ? obj : undefined
    const player = game.players[game.side]
    const era = eras[player.era]
    const next = nextEra(player.era)
    const remaining = (player.advancingUntil ?? game.time) - game.time
    const key = [this.mode,...this.selected,b?.queue.length,b?.progress === 1,obj && mapArt(game,obj).key,
      player.era,player.advancingUntil].join('-')
    if (key !== this.key) {
      el('panel').innerHTML = this.renderPanel(selection)
      if (obj) {
        const art = mapArt(game,obj)
        if (obj.kind === 'unit') art.index = portrait(obj.role)
        this.drawPortrait('portrait',art)
        if (next && el('next-home')) this.drawPortrait('next-home',buildingArt(next.number,player.faction,'main'))
      }
      this.key = key
    }
    if (this.currentEra !== player.era) {
      this.currentEra = player.era
      this.toast(era.title + ' · ' + era.name + ' — Tropas e construções fortalecidas')
    }
    const seconds = Math.ceil(remaining - 1e-8)
    el('era').textContent = era.title + (remaining > 0 ? ' ↑ ' + seconds + 's' : '')
    el('era').title = era.name + (next ? ' · Avance pelo Centro da Cidade' : ' · Era máxima')
    if (next && b?.type === 'main' && b.side === game.side) {
      document.querySelector('[data-action="advance"]')?.classList.toggle('short',player.gold < next.cost)
    }
    if (next && remaining > 0 && el('era-progress')) {
      el<HTMLProgressElement>('era-progress').value = next.time-remaining
      el('remaining').textContent = 'Avançando · ' + seconds + 's'
    }
    el('gold').textContent = game.players[game.side].gold.toLocaleString('pt-BR')
    const pop = game.population(game.side)
    const population = el('population')
    population.textContent = pop.used + '/' + pop.limit
    population.parentElement!.classList.toggle('full', !pop.free)
    population.parentElement!.title = `População · ${pop.used} habitantes · ${pop.reserved} na fila · ${pop.free} vagas livres`
    el('reserved').textContent = pop.reserved ? '+' + pop.reserved + ' na fila' : ''
    const time = Math.floor(game.time)
    el('timer').textContent = [Math.floor(time/60),time%60].map(v => String(v).padStart(2,'0')).join(':')
    el('toast').hidden = game.time >= this.messageUntil
    if (!obj) return
    let text = ''
    if (selection.length > 1) {
      const group = selection.filter(isUnit)
      const names = [...new Set(group.map(u => u.stats.name))]
      text = names.map(n => group.filter(u => u.stats.name === n).length + ' × ' + n).join(' · ')
    } else if ('hp' in obj) {
      text = 'HP ' + Math.ceil(obj.hp) + ' / ' + obj.maxHp
      if (obj.kind === 'building' && obj.type === 'main') {
        const stage = eras[game.players[obj.side].era]
        text = stage.title + ' · ' + stage.name + ' · ' + text
      }
      if (obj.kind === 'unit') {
        text += obj.role === 'worker' ? ' · Ouro ' + obj.cargo : ' · Dano ' + obj.stats.damage
        text += ' · ' + status(obj)
      }
    } else if (obj.kind === 'mine') text = obj.gold.toLocaleString('pt-BR') + ' de ouro restante'
    el('stats').textContent = text
    if (b?.side === game.side && b.progress < 1) el('progress').textContent = Math.floor(b.progress*100) + '%'
    const bar = document.querySelector<HTMLProgressElement>('.queue progress')
    if (bar && b?.queue.length) {
      bar.value = b.queue[0].elapsed / game.faction(b.side).units[b.queue[0].role].time
      el('queue-status').textContent = pop.used >= pop.limit ? 'Fila pausada · Construa uma casa' : 'Fila de produção · ' + b.queue.length
    }
  }

  minimap(view: Phaser.Geom.Rectangle) {
    const ctx = this.ctx
    const scale = ctx.canvas.width / world.width
    ctx.fillStyle = '#2e4531'
    ctx.fillRect(0,0,210,132)
    for (const o of this.game.objects) {
      const size = o.kind === 'unit' ? 3 : o.radius * scale * 1.6
      ctx.fillStyle = 'side' in o ? (this.game.online ? (o.side === this.game.side ? '#86dd63' : '#ef5247') : factions[this.game.players[o.side].faction].color) :
        o.kind === 'mine' ? '#ffcf54' : '#192919'
      ctx.fillRect(o.x*scale-size/2,o.y*scale-size/2,size,size)
    }
    ctx.strokeStyle = '#fff5da'
    ctx.strokeRect(view.x*scale,view.y*scale,view.width*scale,view.height*scale)
  }
}
