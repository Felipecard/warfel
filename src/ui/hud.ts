import { factions, buildable, type Role, type Buildable } from '../config/factions'
import { buildings, rules, world, zone } from '../config/rules'
import { eras, nextEra, upgraded } from '../config/eras'
import type { Battle } from '../shared/battle'
import type { Building, ObjectOnMap, Unit } from '../game/types'
import { mapArt } from '../view/renderer'
import { buildingArt } from '../view/structures'
import { actors, portrait } from '../view/actors'
import { unitArt } from '../view/unitArt'
import { icon } from './icons'
import { audio } from '../audio'

export const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const isUnit = (o: ObjectOnMap): o is Unit => o.kind === 'unit'

const states = { travel: 'Indo à mina', mining: 'Minerando', return: 'Voltando à base', deposit: 'Depositando' }
function status(u: Unit, game: Battle) {
  const o = u.order
  if (o.type === 'gather') return states[o.phase]
  if (o.type === 'build') {
    const site = game.buildings.find(b => b.id === o.site)
    if (site && site.progress >= 1) return u.moving ? 'Indo consertar' : 'Consertando'
    return u.moving ? 'Indo à obra' : 'Construindo'
  }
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
  // Alertas de ataque: vida anterior de cada objeto seu, pings no minimapa e intervalo do aviso.
  private lastHp = new Map<number, number>()
  private pings: { x: number, y: number, at: number }[] = []
  private nextAlert = 0
  private view?: Phaser.Geom.Rectangle
  // Último lado que dominou a zona e avisos já dados, para não repetir.
  private zoneHolder?: number
  private zoneNotes = new Set<string>()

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
    el('zone').innerHTML = `<span class="zone-wait">${icon('swords')} Zona da vitória em <time id="zone-timer"></time></span>
      <span class="zone-bars"><b id="zone-mine"></b><span class="bar mine"><i id="zone-bar-mine"></i></span>
      <em id="zone-state"></em><span class="bar foe"><i id="zone-bar-foe"></i></span><b id="zone-foe"></b></span>`
    el('panel').onclick = event => {
      const button = (event.target as HTMLElement).closest('button')
      if (!button) return
      const action = button.dataset.action
      if (action === 'cancel') {
        const b = this.selection[0]
        if (b?.kind === 'building' && b.side === game.side) game.dequeue(b, Number(button.dataset.index))
        return
      }
      if (action === 'build' || action === 'normal') this.mode = action
      else if (action === 'military' || action === 'archery' || action === 'house' || action === 'tower') {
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
        } else if (b.queue.length >= rules.queueLimit) {
          this.toast('Fila cheia. Clique em um retrato da fila para cancelar.')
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

  toast(message: string, alert = false) {
    this.messageUntil = this.game.time + (alert ? 3 : 2.2)
    el('toast').textContent = message
    el('toast').classList.toggle('alert', alert)
  }

  // Detecta perda de vida nos seus prédios e unidades e avisa onde está o ataque.
  private watchAttacks() {
    const game = this.game
    const seen = new Map<number, number>()
    for (const o of [...game.units, ...game.buildings]) {
      if (o.side !== game.side) continue
      seen.set(o.id, o.hp)
      const before = this.lastHp.get(o.id)
      if (before === undefined || o.hp >= before - .01) continue
      if (!this.pings.some(p => game.time - p.at < 3 && Math.hypot(p.x-o.x, p.y-o.y) < 160)) {
        this.pings.push({ x: o.x, y: o.y, at: game.time })
      }
      const v = this.view
      const onScreen = v && o.x >= v.x && o.x <= v.right && o.y >= v.y && o.y <= v.bottom
      if (game.time < this.nextAlert || onScreen) continue
      this.nextAlert = game.time + 8
      const home = game.home(game.side)
      const base = o.kind === 'building' || (home && Math.hypot(home.x-o.x, home.y-o.y) < 380)
      audio.alarm()
      this.toast(base ? 'Sua base está sob ataque!' : o.role === 'worker' ? 'Seus operários estão sob ataque!' : 'Suas tropas estão sob ataque!', true)
    }
    this.lastHp = seen
  }

  // Painel da zona no topo: contagem antes de despertar, barras depois. Também dá os avisos.
  private watchZone() {
    const game = this.game, state = game.zone, mine = game.side, foe = game.opponent
    const open = game.time >= zone.opensAt
    const panel = el('zone')
    panel.classList.toggle('open', open)
    panel.classList.toggle('soon', !open && game.time >= zone.opensAt - zone.warning)
    const note = (key: string, message: string, alert: boolean, sound?: 'open' | 'taken' | 'lost') => {
      if (this.zoneNotes.has(key)) return
      this.zoneNotes.add(key)
      if (sound) audio.zone(sound)
      this.toast(message, alert)
    }
    if (!open) {
      const left = Math.ceil(zone.opensAt - game.time)
      el('zone-timer').textContent = Math.floor(left/60) + ':' + String(left%60).padStart(2,'0')
      if (left <= zone.warning && game.time > 1) {
        if (!this.zoneNotes.has('warning')) audio.alarm()
        note('warning', 'A zona da vitória desperta em 1 minuto! Prepare suas tropas.', true)
      }
      return
    }
    note('open', 'A zona da vitória despertou! Domine o centro por ' + zone.hold + ' segundos.', false, 'open')
    const percent = (side: number) => Math.floor(state.control[side] * 100)
    el('zone-mine').textContent = percent(mine) + '%'
    el('zone-foe').textContent = percent(foe) + '%'
    el('zone-bar-mine').style.width = percent(mine) + '%'
    el('zone-bar-foe').style.width = percent(foe) + '%'
    el('zone-state').textContent = state.contested ? 'Disputada' : state.holder === mine ? 'Sua' : state.holder === foe ? 'Inimiga' : 'Livre'
    panel.dataset.holder = state.contested ? 'contested' : state.holder === undefined ? '' : state.holder === mine ? 'mine' : 'foe'
    if (state.holder !== undefined && state.holder !== this.zoneHolder) {
      this.zoneHolder = state.holder
      this.zoneNotes.delete('taken')
      this.zoneNotes.delete('lost')
      if (state.holder === mine) note('taken', 'Você domina a zona da vitória!', false, 'taken')
      else note('lost', 'O inimigo domina a zona da vitória!', true, 'lost')
    }
    if (state.control[foe] >= .75) note('danger', 'O inimigo está perto de vencer pela zona!', true, 'lost')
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
    if (b.type === 'tower') {
      const { damage, range, interval } = buildings.tower
      return `<p>Atira flechas sozinha no inimigo mais próximo, preferindo soldados.<br>
        Dano ${upgraded(damage, this.game.players[b.side].era)} a cada ${String(interval).replace('.', ',')}s · Alcance ${range}</p>`
    }
    if (!role) return `<p>Esta casa aumenta o limite da população em ${buildings.house.housing} habitantes.</p>`
    const units = this.game.faction(this.game.side).units
    const stats = units[role]
    // Cinco vagas: retratos das unidades na fila e quadrados vazios no resto.
    const slots = Array.from({ length: rules.queueLimit }, (_, i) => {
      const item = b.queue[i]
      if (!item) return '<span class="slot"></span>'
      return `<button class="slot" data-action="cancel" data-index="${i}"
        title="${units[item.role].name} · Clique para cancelar e recuperar o ouro">
        <canvas id="slot-${i}" width="96" height="96"></canvas>${i ? '' : '<progress max="1"></progress>'}</button>`
    }).join('')
    return `<div class="queue">
      <b id="queue-status">Fila de produção</b>
      <div class="slots">${slots}</div>
      <small class="rally-hint">${b.rally ? 'Ponto de encontro definido' : 'Botão direito no mapa: ponto de encontro'}</small>
      </div>${this.makeCard(role, 'Recrutar', stats.name, stats.cost, stats.time, `<canvas class="face" data-face="${role}" width="128" height="128"></canvas>`)}
      ${b.type === 'main' ? this.advancePanel() : ''}`
  }

  // Carta de produção: imagem à esquerda, nome, legenda e custo à direita.
  private makeCard(action: string, caption: string, name: string, gold: number, time: number, art: string) {
    const color = this.game.faction(this.game.side).color
    return `<button class="make-card" data-action="${action}" data-cost="${gold}" style="--tone:${color}">
      <span class="card-art">${art}</span>
      <span class="text"><em>${caption}</em><b>${name}</b>${cost(gold,time)}</span></button>`
  }

  // Desenha os retratos e prédios das cartas logo depois de montar o painel.
  private paintCards() {
    const player = this.game.players[this.game.side]
    const key = actors(unitArt(player.faction, player.era))
    for (const canvas of document.querySelectorAll<HTMLCanvasElement>('#panel canvas[data-face]')) {
      this.drawFace(canvas, { key, index: portrait(canvas.dataset.face as Role) })
    }
    for (const canvas of document.querySelectorAll<HTMLCanvasElement>('#panel canvas[data-site]')) {
      this.drawPortrait(canvas, buildingArt(player.era, player.faction, canvas.dataset.site as Buildable))
    }
  }

  private renderPanel(selection: ObjectOnMap[]) {
    const obj = selection[0]
    const own = this.game.faction(this.game.side)
    if (!obj) {
      const tip = this.game.players[this.game.side].era < 3 ? 'Selecione o centro da cidade para avançar de era.'
        : 'Selecione suas tropas e ataque com o botão direito.'
      const goal = this.game.time >= zone.opensAt ? 'Domine a zona ou destrua o centro inimigo' : 'Destrua o centro da cidade inimigo'
      return `<div class="details"><h3>${goal}</h3>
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
        const benefit = site.trains ? own.units[site.trains].name : 'housing' in site ? '+' + site.housing + ' habitantes' : 'Defesa automática'
        const badge = site.trains
          ? `<canvas class="badge" data-face="${site.trains}" width="64" height="64"></canvas>`
          : `<span class="badge">${icon('housing' in site ? 'population' : 'swords')}</span>`
        return this.makeCard(type, benefit, own.buildings[type], site.cost, site.time,
          `<canvas class="site" data-site="${type}" width="160" height="160"></canvas>${badge}`)
      }).join('') + '<button data-action="normal">Voltar</button>'
      const hint = this.units.some(u => u.role !== 'worker')
        ? 'Botão direito no inimigo para atacar com os soldados.'
        : 'Botão direito na mina para coletar ouro ou no inimigo para atacar.'
      return info + `<p>Botão direito no chão para mover.<br>${hint}</p><button data-action="build">Construir</button>`
    }
    return info + (obj.kind === 'unit' ? '<p>Botão direito no chão para mover ou em um inimigo para atacar.</p>' : '')
  }

  private faces = new Map<string, [number, number, number]>()

  // Acha a cabeça pelo topo da silhueta e devolve um recorte quadrado em volta do rosto.
  private faceCrop(art: {key: string; index: number}) {
    const id = art.key + '#' + art.index
    const cached = this.faces.get(id)
    if (cached) return cached
    const f = this.textures.getFrame(art.key, art.index)
    const source = f.source.image as HTMLCanvasElement
    const { data } = source.getContext('2d')!.getImageData(f.cutX, f.cutY, f.cutWidth, f.cutHeight)
    const W = f.cutWidth, H = f.cutHeight
    const solid = (x: number, y: number) => data[(y*W + x)*4 + 3] > 120
    const rows = Array.from({ length: H }, (_, y) => { for (let x = 0; x < W; x++) if (solid(x,y)) return true; return false })
    const first = rows.indexOf(true), last = rows.lastIndexOf(true), height = last - first
    // O centro vem do tronco, para a aljava ou a arma erguida não puxarem o recorte.
    let sum = 0, count = 0
    for (let y = first + Math.round(height*.3); y < first + height*.55; y++) for (let x = 0; x < W; x++) if (solid(x,y)) { sum += x; count++ }
    const cx = count ? sum/count : W/2
    const near = Math.max(3, height*.07)
    let top = first
    while (top < last && !Array.from({ length: Math.ceil(near*2) }, (_, i) => Math.round(cx - near + i)).some(x => x >= 0 && x < W && solid(x, top))) top++
    const size = Math.min(W, H, Math.round(height * .3))
    const crop: [number, number, number] = [
      Math.round(Math.min(W - size, Math.max(0, cx - size/2))),
      Math.round(Math.min(H - size, Math.max(0, top - size*.1))), size]
    this.faces.set(id, crop)
    return crop
  }

  private drawFace(target: string | HTMLCanvasElement, art: {key: string; index: number}) {
    const f = this.textures.getFrame(art.key, art.index)
    const [x, y, size] = this.faceCrop(art)
    const canvas = typeof target === 'string' ? el<HTMLCanvasElement>(target) : target
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(f.source.image as HTMLCanvasElement, f.cutX + x, f.cutY + y, size, size, 0, 0, canvas.width, canvas.height)
  }

  private drawPortrait(target: string | HTMLCanvasElement, art: {key: string; index: number}) {
    const f = this.textures.getFrame(art.key,art.index)
    const canvas = typeof target === 'string' ? el<HTMLCanvasElement>(target) : target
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
    const key = [this.mode,...this.selected,b?.queue.map(q => q.role).join(''),!!b?.rally,b?.progress === 1,obj && mapArt(game,obj).key,obj?.kind === 'mine' && mapArt(game,obj).index,
      player.era,player.advancingUntil,game.time >= zone.opensAt].join('-')
    if (key !== this.key) {
      el('panel').innerHTML = this.renderPanel(selection)
      if (obj) {
        const art = mapArt(game,obj)
        if (obj.kind === 'unit') art.index = portrait(obj.role)
        this.drawPortrait('portrait',art)
        if (next && el('next-home')) this.drawPortrait('next-home',buildingArt(next.number,player.faction,'main'))
        this.paintCards()
        if (b?.side === game.side) b.queue.forEach((item, i) => {
          if (el('slot-' + i)) this.drawFace('slot-' + i, { key: actors(unitArt(player.faction, player.era)), index: portrait(item.role) })
        })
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
    for (const card of document.querySelectorAll<HTMLElement>('#panel [data-cost]')) {
      card.classList.toggle('short', player.gold < Number(card.dataset.cost))
    }
    const pop = game.population(game.side)
    const population = el('population')
    population.textContent = pop.used + '/' + pop.limit
    population.parentElement!.classList.toggle('full', !pop.free)
    population.parentElement!.title = `População · ${pop.used} habitantes · ${pop.reserved} na fila · ${pop.free} vagas livres`
    el('reserved').textContent = pop.reserved ? '+' + pop.reserved + ' na fila' : ''
    const time = Math.floor(game.time)
    el('timer').textContent = [Math.floor(time/60),time%60].map(v => String(v).padStart(2,'0')).join(':')
    this.watchAttacks()
    this.watchZone()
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
        text += ' · ' + status(obj, game)
      }
    } else if (obj.kind === 'mine') text = obj.gold.toLocaleString('pt-BR') + ' de ouro restante'
    el('stats').textContent = text
    if (b?.side === game.side && b.progress < 1) el('progress').textContent = Math.floor(b.progress*100) + '%'
    const bar = document.querySelector<HTMLProgressElement>('.queue progress')
    if (bar && b?.queue.length) {
      bar.value = b.queue[0].elapsed / game.faction(b.side).units[b.queue[0].role].time
      el('queue-status').textContent = pop.used >= pop.limit ? 'Fila pausada · Construa uma casa' : 'Fila de produção · ' + b.queue.length + '/' + rules.queueLimit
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
    // Zona da vitória: tracejada enquanto dorme, com a cor de quem domina depois.
    const state = this.game.zone
    const open = this.game.time >= zone.opensAt
    ctx.save()
    ctx.setLineDash(open ? [] : [3,3])
    ctx.lineWidth = open ? 2 : 1
    ctx.strokeStyle = !open ? '#fff5da99' : state.contested ? '#ffe27a' :
      state.holder === undefined ? '#fff5da' : state.holder === this.game.side ? '#86dd63' : '#ef5247'
    ctx.beginPath()
    ctx.arc(zone.x*scale, zone.y*scale, zone.radius*scale, 0, Math.PI*2)
    ctx.stroke()
    ctx.restore()
    ctx.strokeStyle = '#fff5da'
    ctx.strokeRect(view.x*scale,view.y*scale,view.width*scale,view.height*scale)
    this.view = view
    // Ping de ataque: anéis vermelhos que se expandem por três segundos.
    this.pings = this.pings.filter(p => this.game.time - p.at < 3)
    for (const p of this.pings) {
      const age = this.game.time - p.at
      for (const offset of [0, .5]) {
        const t = (age*1.2 + offset) % 1
        ctx.strokeStyle = `rgba(255,80,60,${(1-t)*(1-age/3)})`
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(p.x*scale, p.y*scale, 3 + t*14, 0, Math.PI*2)
        ctx.stroke()
      }
    }
    ctx.lineWidth = 1
  }
}
