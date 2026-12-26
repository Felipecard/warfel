import type { Battle } from './shared/battle'
import type { Faction } from './config/factions'

const folder = '/art/som/'
// Compensa a diferença de volume e o silêncio inicial de cada gravação.
const effects = {
  click: { file: 'click-mouse-menu', gain: .29, offset: .362, gap: .025 },
  pickaxe: { file: 'picareta-operario-batendo', gain: .12, offset: .038, gap: .16 },
  // Uma única martelada da gravação, com volume próximo ao da picareta.
  hammer: { file: 'consertando-ou-construindo', gain: .6, offset: 7.04, gap: .16 },
  completed: { file: 'construcao-concluida', gain: .48, offset: .028, gap: .45 },
  end: { file: 'fim-de -jogo', gain: .4, offset: .075, gap: 1 },
  victory: { file: 'vitoria', gain: .5, offset: .02, gap: 1 },
  orcsVictory: { file: 'orcs-vencendo', gain: .7, offset: .93, gap: 1 },
  begin: { file: 'incio-game', gain: .3, offset: 1, gap: 1 },
  advanced: { file: 'passando-de -era', gain: .9, offset: .23, gap: 1 },
  humans: { file: 'ataque-humano', gain: .34, offset: .034, gap: .22 },
  orcs: { file: 'ataque-orc', gain: .23, offset: .045, gap: .35 },
  elves: { file: 'ataque-elfo', gain: 1.85, offset: .105, gap: .22 },
  arrow: { file: 'flecha', gain: .88, offset: .175, gap: .15 },
  trained: { file: 'nascimento-tropa', gain: .92, offset: .13, gap: .25 },
  workerOrder: { file: 'operario-ordem', gain: .95, offset: 1.11, gap: .6 },
  orcWorkerOrder: { file: 'operario-orc', gain: .38, offset: .04, gap: .6 },
  death: { file: 'morte', gain: .59, offset: .08, gap: .2 },
  collapse: { file: 'construçao-quebrando', gain: .55, offset: .78, gap: .85 },
  destroyed: { file: 'predio-destruido', gain: .25, offset: .04, gap: .85 },
  alarm: { file: 'sino-ataque', gain: .8, offset: .08, gap: 4 },
  // Gravação bem mais alta que as outras: volume reduzido para ficar próximo do sino.
  horn: { file: 'corneta-inicio-tomada-area-central', gain: .22, offset: .1, gap: 5 }
}
type Recording = keyof typeof effects
type Sound = Recording | 'crack'
// O primeiro dano usa apenas o início do desabamento, com volume menor.
const crack = { ...effects.collapse, gain: .34, gap: .5 }

class GameAudio {
  private music = new Audio()
  private context?: AudioContext
  private buffers = new Map<Recording, AudioBuffer>()
  private clickReady?: Promise<void>
  private active = new Set<AudioBufferSourceNode>()
  private next = new Map<Sound, number>()
  private paused = false
  private faction?: Faction
  muted = false

  constructor() {
    this.music.loop = true
    // O navegador pode bloquear a primeira tentativa até um gesto do jogador.
    window.addEventListener('pointerdown', () => this.prepare(), { once: true })
    window.addEventListener('click', event => {
      this.sync()
      if (event.composedPath().some(el => el instanceof HTMLButtonElement)) void this.click()
    })
    window.addEventListener('change', event => {
      if (event.target instanceof HTMLSelectElement) void this.click()
    })
    window.addEventListener('keydown', () => this.sync())
    document.addEventListener('visibilitychange', () => this.sync())
  }

  private get silent() { return this.muted || document.hidden }

  private async load(context: AudioContext, sound: Recording) {
    const file = folder + effects[sound].file + '.mp3'
    try {
      const response = await fetch(file)
      const buffer = await context.decodeAudioData(await response.arrayBuffer())
      this.buffers.set(sound,buffer)
    } catch (error) {
      console.warn('Falha ao carregar',file,error)
    }
  }

  private prepare() {
    if (this.context || !window.AudioContext) return
    const context = this.context = new AudioContext()
    this.clickReady = this.load(context,'click')
    for (const key of Object.keys(effects) as Recording[]) {
      if (key !== 'click') void this.load(context,key)
    }
  }

  private async click() {
    if (this.silent) return
    this.prepare()
    const ctx = this.context
    if (!ctx) return
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {})
    await this.clickReady
    this.play('click')
  }

  private sync() {
    if (this.silent || this.paused) {
      this.music.pause()
      if (this.silent) this.stopEffects()
      return
    }
    if (this.context?.state === 'suspended') void this.context.resume().catch(() => {})
    if (this.music.paused && !this.music.error) {
      void this.music.play().catch(error => {
        if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') console.warn(error)
      })
    }
  }

  toggle() {
    this.muted = !this.muted
    this.sync()
  }

  pause(value: boolean) {
    this.paused = value
    if (value) this.stopEffects()
    this.sync()
  }

  finish(victory: boolean) {
    // Toca junto com o menu de resultado, alguns segundos depois da queda do castelo.
    this.play(!victory ? 'end' : this.faction === 'orcs' ? 'orcsVictory' : 'victory')
    this.paused = true
    this.music.pause()
  }

  // Sino do aviso de ataque.
  alarm() {
    this.play('alarm')
  }

  // Zona da vitória: corneta ao despertar, conclusão quando você domina, sino quando perde.
  zone(event: 'open' | 'taken' | 'lost') {
    this.play(event === 'open' ? 'horn' : event === 'taken' ? 'completed' : 'alarm')
  }

  // Toca quando a tela de carregamento some e a batalha aparece.
  begin() {
    this.play('begin')
  }

  menu() {
    this.stopEffects()
    this.music.volume = .22
    this.music.src = folder + 'musica-menu.mp3'
    this.pause(false)
  }

  start(match: Battle) {
    this.stopEffects()
    this.prepare()
    this.music.volume = .17
    this.music.src = folder + 'musica-fundo-jogo.mp3'
    this.faction = match.players[match.side].faction
    this.pause(false)
    match.onSound = ({event,role,side}) => {
      if (event === 'attack') this.play(role === 'ranged' ? 'arrow' : role === 'worker' ? 'pickaxe' : match.players[side].faction)
      else if (event === 'damaged' || event === 'destroyed') this.play(event === 'damaged' ? 'crack' : 'destroyed')
      else if (event === 'workerOrder' && side === match.side && this.faction === 'orcs') this.play('orcWorkerOrder')
      else if (event === 'death' || side === match.side) this.play(event)
    }
  }

  private play(sound: Sound) {
    const ctx = this.context
    const buffer = this.buffers.get(sound === 'crack' ? 'collapse' : sound)
    if (!ctx || !buffer || this.silent || ctx.state !== 'running') return
    if (this.paused && sound !== 'click') return
    // Uma salva simultânea usa um único efeito, mesmo com muitos soldados.
    if (ctx.currentTime < (this.next.get(sound) ?? 0)) return
    const { gain, offset, gap } = sound === 'crack' ? crack : effects[sound]
    this.next.set(sound,ctx.currentTime + gap)
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const volume = ctx.createGain()
    volume.gain.value = gain
    source.connect(volume).connect(ctx.destination)
    this.active.add(source)
    source.onended = () => this.active.delete(source)
    if (sound === 'crack') {
      volume.gain.setValueAtTime(gain,ctx.currentTime+.42)
      volume.gain.linearRampToValueAtTime(0,ctx.currentTime+.72)
      source.start(0,offset,.72)
    } else if (sound === 'workerOrder') {
      source.start(0,offset,.79)
    } else if (sound === 'click' || sound === 'pickaxe' || sound === 'hammer') {
      source.start(0,offset,sound === 'click' ? .18 : .35)
    } else source.start(0,offset)
  }

  private stopEffects() {
    for (const source of this.active) source.stop()
    this.active.clear()
    this.next.clear()
  }
}

export const audio = new GameAudio()
