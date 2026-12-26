import Phaser from 'phaser'
import { buildings, rules, world } from '../config/rules'
import { matchArt, unitSheets } from './unitArt'
import type { Battle } from '../shared/battle'
import { clamp, copy, distance } from '../game/movement'
import type { Point } from '../game/types'
import { el, Hud } from '../ui/hud'
import { prepareCastles, Renderer } from './renderer'
import { prepareActors } from './actors'
import { prepareAftermath } from './aftermath'
import { loadStructures, prepareStructures } from './structures'

class Battlefield extends Phaser.Scene {
  private readonly art
  private hud!: Hud
  private view!: Renderer
  private keys = new Set<string>()
  private pointer = { x: 0, y: 0 }
  private start?: Point
  private lastTreeClick?: number
  private networkDebug = false
  private ended = false
  // Instante em que a partida acabou. O resultado aparece alguns segundos depois.
  private endingAt?: number
  private abort = new AbortController()
  // Grupos de controle: Shift + número salva, número seleciona, dois toques centralizam.
  private groups = new Map<string, number[]>()
  private lastGroup?: { key: string, at: number }

  constructor(private match: Battle, private pauseGame: () => void, private finish: (victory: boolean) => void, private loading?: Loading) {
    super('battle')
    this.art = matchArt(match.players.map(p=>p.faction))
  }

  preload() {
    if (this.loading) this.load.on('progress', this.loading.progress)
    this.load.image('prado','/art/prado.png')
    this.load.image('terra','/art/terra.png')
    this.load.image('castle-source','/art/castelos.png')
    loadStructures(this)
    this.load.spritesheet('casas','/art/casas.png',{ frameWidth: 724, frameHeight: 724 })
    this.load.spritesheet('vilas','/art/vilas.png', { frameWidth: 512, frameHeight: 512 })
    this.load.image('flecha','/art/flecha.png')
    this.load.spritesheet('ouro','/art/ouro.png', { frameWidth: 418, frameHeight: 418 })
    this.load.spritesheet('arvoredo','/art/arvoredo.png', { frameWidth: 418, frameHeight: 418 })
    for (const faction of this.art) {
      const name = unitSheets[faction]
      const weapon = faction.startsWith('orcs') ? 'tacape' : 'espada'
      this.load.image(faction,'/art/movimento/' + name + '.png')
      this.load.image('queda-' + faction,'/art/queda/' + name + '.png')
      this.load.image(faction+'-worker','/art/acao/'+name+'-picareta.png')
      this.load.image(faction+'-melee','/art/acao/'+name+'-'+weapon+'.png')
      this.load.image(faction+'-ranged','/art/acao/'+name+'-arco.png')
    }
  }

  private get cam() { return this.cameras.main }
  private get minZoom() { return Math.max(this.cam.width/world.width, this.cam.height/world.height) }
  private get cursor() { return this.cam.getWorldPoint(this.pointer.x,this.pointer.y) }
  private get paused() { return el<HTMLDialogElement>('dialog').open || this.ended || this.endingAt !== undefined }

  create() {
    prepareActors(this,this.art)
    prepareCastles(this)
    prepareStructures(this)
    prepareAftermath(this,this.art)
    this.hud = new Hud(this.match, this.pauseGame, this.textures)
    this.match.onNotice = message => this.hud.toast(message)
    this.view = new Renderer(this, this.match)
    this.cam.setBounds(0,0,world.width,world.height)
    this.cam.setZoom(Math.max(this.minZoom,this.cam.width/rules.defaultView))
    this.center()
    this.scale.on('resize', () => this.cam.setZoom(Math.max(this.minZoom,this.cam.zoom)))
    this.bindControls()
    // Espera o primeiro quadro ser desenhado antes de remover a tela de carregamento.
    const loading = this.loading
    if (loading) this.game.events.once(Phaser.Core.Events.POST_RENDER, () => loading.done())
  }

  private group(key: string, save: boolean, at: number) {
    const hud = this.hud
    if (save) {
      const own = hud.selection.filter(o => 'side' in o && o.side === this.match.side).map(o => o.id)
      if (!own.length) return hud.toast('Selecione suas unidades para salvar o grupo ' + key + '.')
      this.groups.set(key, own)
      return hud.toast('Grupo ' + key + ' salvo.')
    }
    const alive = (this.groups.get(key) ?? []).filter(id => this.match.objects.some(o => o.id === id))
    if (!alive.length) return
    this.groups.set(key, alive)
    hud.mode = 'normal'
    hud.selected = new Set(alive)
    const twice = this.lastGroup?.key === key && at - this.lastGroup.at < 400
    this.lastGroup = { key, at }
    if (twice) {
      const members = this.match.objects.filter(o => alive.includes(o.id))
      this.cam.centerOn(members.reduce((s,o) => s+o.x, 0)/members.length, members.reduce((s,o) => s+o.y, 0)/members.length)
    }
  }

  private center() {
    const home = this.match.home(this.match.side)
    // No lado direito a mina fica abaixo da base. Preserve espaço para o telhado.
    const offsetY = this.match.side ? Math.min(65,this.cam.height/(2*this.cam.zoom)-185) : -115
    if (home) this.cam.centerOn(home.x, home.y + offsetY)
  }

  private point(e: PointerEvent | WheelEvent) {
    const rect = this.game.canvas.getBoundingClientRect()
    this.pointer = { x: e.clientX-rect.left, y: e.clientY-rect.top }
  }

  private pick(p: Point) {
    const objects = this.match.objects.filter(o => o.kind !== 'rock')
    return objects.reverse().find(o => {
      const unit = o.kind === 'unit'
      const tower = o.kind === 'building' && o.type === 'tower'
      return distance(p, { x: o.x, y: o.y - o.radius * (unit ? .6 : tower ? 1.6 : .35) }) < o.radius * (unit ? 1.52 : tower ? 2 : 1.12)
    })
  }

  private select({ shiftKey: shift, timeStamp }: PointerEvent) {
    const a = this.start!, b = this.cursor
    const picked = this.pick(b)
    const hud = this.hud
    const dragging = distance(a,b)*this.cam.zoom > 5
    const previous = this.lastTreeClick
    this.lastTreeClick = undefined
    if (!this.match.online && !dragging && !picked && hud.mode === 'normal' &&
        this.view.isSecretTree(a) && this.view.isSecretTree(b)) {
      if (previous !== undefined && timeStamp-previous <= 400) {
        const side = this.match.side
        this.match.players[side].gold += 1000
        this.match.effects.push({ type: 'gold', ...copy(b), side, text: '+1.000', age: 0, duration: 1 })
      } else this.lastTreeClick = timeStamp
      return
    }
    hud.mode = 'normal'
    if (!shift || (!dragging && picked && !('role' in picked && picked.side === this.match.side)) || !hud.units.length) hud.selected.clear()
    if (dragging) {
      for (const u of this.match.units) {
        if (u.side === this.match.side && (u.x-a.x)*(u.x-b.x) <= 0 && (u.y-a.y)*(u.y-b.y) <= 0) hud.selected.add(u.id)
      }
    } else if (picked) {
      if (shift && hud.selected.has(picked.id)) hud.selected.delete(picked.id)
      else hud.selected.add(picked.id)
    }
    hud.update()
  }

  private bindControls() {
    const canvas = this.game.canvas
    const options = { signal: this.abort.signal }
    const hud = this.hud
    canvas.addEventListener('contextmenu', e => e.preventDefault(), options)
    canvas.addEventListener('pointermove', e => this.point(e), options)
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || hud.placing) this.lastTreeClick = undefined
      if (this.paused) return
      this.point(e)
      const goal = this.cursor
      if (e.button === 2) {
        if (hud.mode !== 'normal') { hud.mode = 'normal'; return }
        const picked = this.pick(goal)
        const site = hud.selection[0]
        // Prédio de treino selecionado sem unidades: o clique define o ponto de encontro.
        if (!hud.units.length && site?.kind === 'building' && site.side === this.match.side && buildings[site.type].trains) {
          const spot = picked?.kind === 'mine' ? copy(picked) : goal
          this.match.setRally(site, spot)
          return
        }
        const message = this.match.command(hud.units,goal,picked)
        if (message) hud.toast(message)
      } else if (e.button === 0) {
        if (hud.placing && hud.builder) {
          if (this.match.build(hud.builder,goal,hud.placing)) hud.mode = 'normal'
          else hud.toast('Local ocupado ou muito próximo de um obstáculo.')
          return
        }
        canvas.setPointerCapture(e.pointerId)
        this.start = copy(goal)
      }
    },options)
    canvas.addEventListener('pointerup', e => {
      if (this.start && e.button === 0 && !this.paused) {
        this.point(e)
        this.select(e)
      }
      this.start = undefined
    },options)
    canvas.addEventListener('wheel', e => {
      this.lastTreeClick = undefined
      e.preventDefault()
      if (this.paused) return
      this.point(e)
      const before = this.cursor
      const cam = this.cam
      const z = clamp(cam.zoom * (e.deltaY > 0 ? .89 : 1/.89),this.minZoom, Math.max(this.minZoom,rules.maxZoom))
      cam.setZoom(z)
      cam.centerOn(before.x + (cam.width/2-this.pointer.x)/z, before.y + (cam.height/2-this.pointer.y)/z)
    },{ ...options, passive: false })
    window.addEventListener('keydown', e => {
      if (this.paused) return
      this.keys.add(e.code)
      if (e.repeat) return
      if (e.code === 'F2') {
        e.preventDefault()
        hud.debug = !hud.debug
      }
      if (e.code === 'F3' && this.match.online) {
        e.preventDefault()
        this.networkDebug = !this.networkDebug
      }
      if (e.code === 'Space') { e.preventDefault(); this.center() }
      if (/^Digit[1-9]$/.test(e.code) && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault()
        this.group(e.code.slice(5), e.shiftKey, e.timeStamp)
      }
      if (e.code === 'Escape') {
        e.preventDefault()
        if (hud.mode !== 'normal') hud.mode = 'normal'
        else this.pauseGame()
      }
    },options)
    window.addEventListener('keyup', e => this.keys.delete(e.code),options)
    window.addEventListener('blur', () => { this.keys.clear(); this.start = undefined },options)
    el('map').addEventListener('pointerdown', e => {
      const r = el('map').getBoundingClientRect()
      this.cam.centerOn((e.clientX-r.left)/r.width*world.width,(e.clientY-r.top)/r.height*world.height)
    },options)
  }

  dispose() { this.abort.abort() }

  update(time: number, delta: number) {
    if (this.paused) {
      this.keys.clear()
      this.start = undefined
      this.lastTreeClick = undefined
      if (this.ended || (!this.match.online && this.endingAt === undefined)) return
    }
    const dt = Math.min(delta/1000, .15)
    const pressed = (a: string,b: string) => Number(this.keys.has(a) || this.keys.has(b))
    const speed = rules.cameraSpeed*dt / this.cam.zoom
    this.cam.scrollX += speed*(pressed('KeyD','ArrowRight') - pressed('KeyA','ArrowLeft'))
    this.cam.scrollY += speed*(pressed('KeyS','ArrowDown') - pressed('KeyW','ArrowUp'))
    this.match.update(dt)
    this.hud.update()
    this.hud.minimap(this.cam.worldView)
    this.view.draw(this.hud.selected,this.cursor,this.hud.placing,this.hud.debug,this.start)
    el('debug').hidden = !this.hud.debug && !this.networkDebug
    if (this.hud.debug || this.networkDebug) {
      el('debug').textContent = 'FPS ' + Math.round(this.game.loop.actualFps) + ' · ' + this.match.units.length + ' unidades\n' + this.match.debugInfo()
    }
    if (this.match.winner !== undefined) {
      // Deixa o desabamento e o som do prédio destruído acontecerem antes do resultado.
      // Se o adversário saiu, não há queda para assistir.
      const left = 'disconnected' in this.match && this.match.disconnected
      this.endingAt ??= time
      if (left || time - this.endingAt >= rules.resultDelay * 1000) {
        this.ended = true
        this.finish(this.match.winner === this.match.side)
      }
    }
  }
}

export interface Loading {
  progress(value: number): void
  done(): void
}

export function launch(match: Battle, pause: () => void, finish: (victory: boolean) => void, loading?: Loading) {
  const scene = new Battlefield(match,pause,finish,loading)
  const game = new Phaser.Game({
    type: Phaser.CANVAS, parent: 'field', scene,
    scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
    backgroundColor: '#263922', banner: false, audio: { noAudio: true }
  })
  return () => {
    scene.dispose()
    game.destroy(true)
  }
}
