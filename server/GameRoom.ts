import type { Faction } from '../src/config/factions'
import { Room, type Client } from '@colyseus/core'
import { Match } from '../src/game/match'
import type { Side } from '../src/game/types'
import { commandSchema, tickRate, patchMs, type Feedback } from '../src/shared/protocol'
import { GameState, PlayerState } from '../src/shared/state'
import { execute } from './commands'
import type { Reason } from '../src/shared/battle'
import { sync } from './sync'

export class GameRoom extends Room<{state: GameState}> {
  maxClients = 2
  maxMessagesPerSecond = 40
  patchRate = patchMs
  state = new GameState({phase:'lobby',tick:0,winner:-1,reason:'',zone0:0,zone1:0,zoneHolder:-1,zoneContested:false})
  private game?: Match
  private feedback: Feedback = {visuals:[],sounds:[]}
  private sent = new WeakSet<object>()

  private log(message: string) { console.info('['+this.roomId+']',message) }

  async onCreate() {
    await this.setPrivate(true)
    this.log('Room created')
    this.onMessage('command',(client,raw: unknown) => {
      const player = this.state.players.get(client.sessionId)
      if (!player?.connected) return
      const result = commandSchema.safeParse(raw)
      if (!result.success) return client.send('notice','Comando inválido.')
      const cmd = result.data
      if (this.state.phase === 'lobby') {
        if (cmd.type === 'SELECT_FACTION') {
          player.faction = cmd.faction
          player.ready = false
        } else if (cmd.type === 'READY') {
          player.ready = cmd.ready
          this.log('Player '+(player.side+1)+(cmd.ready?' ready':' waiting'))
          const players = [...this.state.players.values()]
          if (players.length === 2 && players.every(p=>p.connected && p.ready)) this.begin()
        }
        return
      }
      if (this.state.phase !== 'playing' || !this.game || cmd.type === 'READY' || cmd.type === 'SELECT_FACTION') return
      const before = this.game.effects.length
      const error = execute(this.game,player.side as Side,cmd)
      if (error) return client.send('notice',error)
      // O círculo de confirmação de um clique só interessa a quem deu a ordem.
      const marker = this.game.effects[before]
      if (marker?.type === 'move' || marker?.type === 'command') {
        this.sent.add(marker)
        client.send('feedback',{visuals:[marker],sounds:[]} satisfies Feedback)
      }
    })
    this.onMessage('*',client => client.send('notice','Comando desconhecido.'))
  }

  onAuth() { return this.state.phase === 'lobby' }

  onJoin(client: Client) {
    const players = this.state.players
    const side = [...players.values()].some(p=>p.side === 0) ? 1 : 0
    players.set(client.sessionId,new PlayerState({
      side, faction:side ? 'orcs' : 'humans', ready:false, connected:true, gold:0, era:1, advancingUntil:0,
      trainedWorkers:0, trainedMelee:0, trainedRanged:0, mined:0, lost:0, built:0, razed:0
    }))
    this.log('Player '+(side+1)+' joined')
  }

  private begin() {
    void this.lock()
    const [a,b] = [...this.state.players.values()].sort((a,b)=>a.side-b.side)
    const game = this.game = new Match(a.faction as Faction,b.faction as Faction,false)
    game.onSound = cue => this.feedback.sounds.push(cue)
    sync(this.state,game)
    this.state.phase = 'playing'
    this.log('Match started')
    this.setFixedTimestep(({dt})=>{
      if (this.state.phase !== 'playing') return
      game.step(dt)
      this.state.tick++
      for (const effect of game.effects) {
        if (this.sent.has(effect)) continue
        this.sent.add(effect)
        this.feedback.visuals.push({...effect})
      }
      if (game.winner !== undefined) this.end(game.winner,game.reason ?? 'destroyed')
      sync(this.state,game)
      if (this.feedback.sounds.length || this.feedback.visuals.length) {
        this.broadcast('feedback',this.feedback)
        this.feedback = {visuals:[],sounds:[]}
      }
    },tickRate)
  }

  private end(winner: Side, reason: Reason) {
    this.setTimestep()
    this.state.winner = winner
    this.state.reason = reason
    this.state.phase = 'ended'
    this.log('Match ended · Player '+(winner+1)+' · '+reason)
    this.clock.setTimeout(()=>{ void this.disconnect() },30000)
  }

  onLeave(client: Client) {
    const player = this.state.players.get(client.sessionId)
    if (!player) return
    this.log('Player '+(player.side+1)+' disconnected')
    player.connected = false
    if (this.state.phase === 'lobby') {
      this.state.players.delete(client.sessionId)
      for (const other of this.state.players.values()) other.ready = false
    } else if (this.state.phase === 'playing') {
      this.end(player.side === 0 ? 1 : 0,'disconnect')
    }
  }

  onDispose() { this.log('Room disposed') }
}
