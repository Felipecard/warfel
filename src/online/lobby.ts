import { Client } from '@colyseus/sdk'
import { factionIds, factions, type Faction } from '../config/factions'
import { roomName, type Feedback } from '../shared/protocol'
import type { GameState } from '../shared/state'
import { icon } from '../ui/icons'
import { OnlineMatch, send, type DuelRoom } from './OnlineMatch'

const serverUrl = import.meta.env.VITE_GAME_SERVER_URL || (import.meta.env.DEV ? 'http://localhost:2567' : '')
const failed = 'Não foi possível conectar ao servidor.'
const button = (id:string) => document.getElementById(id) as HTMLButtonElement

export class Lobby {
  private room?: DuelRoom
  private attempt = 0
  private timer?: number
  private faction: Faction = 'humans'
  match?: OnlineMatch

  constructor(private dialog: HTMLDialogElement, private start: (match: OnlineMatch)=>void,
    private returnToMenu: ()=>void) {}

  leave() {
    this.attempt++
    window.clearTimeout(this.timer)
    const room = this.room
    this.room = undefined
    this.match = undefined
    if (room?.connection.isOpen) void room.leave()
  }

  private show(body: string, back = 'Voltar') {
    this.dialog.innerHTML = '<section class="duel"><h2>Multiplayer 1v1</h2>'+body+
      '<button id="leave">'+back+'</button></section>'
    button('leave').onclick = () => {
      this.leave()
      this.dialog.close()
    }
    this.dialog.oncancel = () => this.leave()
    if (!this.dialog.open) this.dialog.showModal()
  }

  open(faction: Faction, code = '', error = '') {
    this.faction = faction
    this.show(`
      <p role="alert"></p>
      <button class="primary" id="create">Criar sala</button>
      <form id="join">
        <label for="code">Entrar em sala</label>
        <div><input id="code" placeholder="Código da sala" maxlength="32" required
          autocapitalize="off" autocomplete="off" spellcheck="false">
          <button type="submit">Entrar</button></div>
      </form>`)
    this.dialog.querySelector('p')!.textContent = error
    const input = this.dialog.querySelector('input')!
    input.value = code
    if (code) input.focus()
    button('create').onclick = () => void this.connect()
    this.dialog.querySelector('form')!.onsubmit = e => {
      e.preventDefault()
      const value = input.value.trim()
      if (/^[a-zA-Z0-9_-]{1,32}$/.test(value)) void this.connect(value)
      else this.open(faction,value,'Sala não encontrada.')
    }
  }

  private retry(code?: string) {
    this.leave()
    this.show('<p role="alert">'+failed+'</p><button class="primary" id="retry">Tentar novamente</button>')
    button('retry').onclick = () => void this.connect(code)
    button('leave').onclick = () => this.open(this.faction,code)
  }

  private async connect(code?: string) {
    this.show('<p role="status">Conectando ao servidor…</p><small>A primeira conexão pode levar cerca de um minuto.</small>','Cancelar')
    const attempt = ++this.attempt
    this.timer = window.setTimeout(()=>this.retry(code),90000)
    let room: DuelRoom
    try {
      if (!serverUrl) throw Error('VITE_GAME_SERVER_URL')
      const client = new Client(serverUrl)
      room = await (code ? client.joinById<GameState>(code) : client.create<GameState>(roomName))
    } catch (e) {
      if (attempt !== this.attempt) return
      window.clearTimeout(this.timer)
      const message = e instanceof Error ? e.message : ''
      if (code && /locked|full/i.test(message)) this.open(this.faction,code,'Sala cheia.')
      else if (code && /not found|invalid room|does not exist/i.test(message)) this.open(this.faction,code,'Sala não encontrada.')
      else this.retry(code)
      return
    }
    room.reconnection.enabled = false
    if (attempt !== this.attempt) { void room.leave(); return }
    this.room = room
    room.onMessage('notice',(text:string)=>this.match?.onNotice?.(text))
    room.onMessage('feedback',(data:Feedback)=>this.match?.feedback(data))
    room.onLeave(()=>{
      if (this.room !== room || this.match?.winner !== undefined) return
      if (!this.match) return this.retry(code)
      this.returnToMenu()
      this.open(this.faction,'','Conexão perdida. A partida foi encerrada.')
    })
    room.onStateChange(state=>{
      if (this.room !== room || !state.players.has(room.sessionId)) return
      window.clearTimeout(this.timer)
      if (state.phase === 'lobby') this.render(room)
      else if (this.match) this.match.sync(state)
      else {
        this.dialog.close()
        this.match = new OnlineMatch(room)
        this.start(this.match)
      }
    })
    send(room,{type:'SELECT_FACTION',faction:this.faction})
  }

  private render(room: DuelRoom) {
    const {players} = room.state
    const own = players.get(room.sessionId)!
    this.show(`
      <label for="invite">Código da sala</label>
      <div class="invitation">
        <input id="invite" readonly>
        <button id="copy-code">Copiar código</button>
        <button id="copy-link">Copiar link</button>
      </div>
      <div class="seats">${[0,1].map(side=>{
        const player = [...players.values()].find(p=>p.side === side)
        const faction = player?.faction as Faction
        return `<article>
          <strong>Jogador ${side+1}${side === own.side ? ' · Você' : ''}</strong>
          ${player ? `<span style="color:${factions[faction].color}">${icon(faction)} ${factions[faction].name}</span>
            <small class="${player.ready?'ready':''}">${player.ready?'Pronto':'Escolhendo facção'}</small>`
            : '<small>Aguardando adversário…</small>'}
        </article>`
      }).join('')}</div>
      <div class="teams">${factionIds.map(id=>`<button data-team="${id}" aria-pressed="${id===own.faction}">${factions[id].name}</button>`).join('')}</div>
      <button class="primary" id="ready">${own.ready?'Cancelar pronto':'Pronto'}</button>
      <small>A partida começa quando os dois estiverem prontos.</small>
    `,'Sair da sala')
    const invite = this.dialog.querySelector('input')!
    invite.value = room.roomId
    const link = new URL(location.pathname,location.origin)
    link.searchParams.set('room',room.roomId)
    const copy = (id:string,value:string) => {
      const btn = button(id)
      const label = btn.textContent
      btn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(value)
          btn.textContent = 'Copiado!'
          window.setTimeout(()=>{ btn.textContent = label },1500)
        } catch {
          invite.value = value
          invite.select()
          invite.onblur = () => { invite.value = room.roomId }
        }
      }
    }
    copy('copy-code',room.roomId)
    copy('copy-link',link.href)
    for (const btn of this.dialog.querySelectorAll<HTMLButtonElement>('[data-team]')) {
      btn.onclick = () => {
        this.faction = btn.dataset.team as Faction
        send(room,{type:'SELECT_FACTION',faction:this.faction})
      }
    }
    button('ready').onclick = () => send(room,{type:'READY',ready:!own.ready})
  }
}
