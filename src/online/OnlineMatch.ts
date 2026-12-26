import type { Room } from '@colyseus/sdk'
import { troopStats } from '../config/eras'
import type { Faction, Role, Buildable, Structure } from '../config/factions'
import type { Building, Facing, ObjectOnMap, Order, Player, Point, Side, Unit } from '../game/types'
import { Battle, type Reason, type Visual } from '../shared/battle'
import { needsWork } from '../game/economy'
import { patchMs, tickRate, type Command, type Feedback } from '../shared/protocol'
import type { GameState, UnitState } from '../shared/state'

export type DuelRoom = Room<any,GameState>
export function send(room: DuelRoom, command: Command) {
  room.send('command',command)
}

function players(state: GameState): [Player,Player] {
  const seats = [...state.players.values()]
  function player(side: Side): Player {
    const p = seats.find(seat=>seat.side===side)!
    return {faction:p.faction as Faction, era:p.era as Player['era'],gold:p.gold,advancingUntil:p.advancingUntil || undefined,
      stats:{trained:{worker:p.trainedWorkers,melee:p.trainedMelee,ranged:p.trainedRanged},
        mined:p.mined,lost:p.lost,built:p.built,razed:p.razed}}
  }
  return [player(0),player(1)]
}

function order(u: UnitState): Order {
  switch (u.order) {
    case 'move': return {type:'move',goal:{x:u.goalX,y:u.goalY}}
    case 'attack': case 'raid': return {type:u.order,target:u.target}
    case 'gather': return {type:'gather',mine:u.target,time:u.gatherTime,
      phase:u.gatherPhase as Extract<Order,{type:'gather'}>['phase']}
    case 'build': return {type:'build',site:u.target,time:u.gatherTime}
    default: return {type:'idle'}
  }
}

// Projeção para a cena. Somente o servidor avança as ordens e altera o Schema.
export class OnlineMatch extends Battle {
  private elapsed = 0
  private samples: {unit:Unit; from:Point; to:Point}[] = []
  private born = new WeakMap<Visual,number>()
  disconnected = false

  constructor(private room: DuelRoom) {
    super(players(room.state),room.state.players.get(room.sessionId)!.side as Side,true)
    this.sync(room.state)
  }

  sync(state: GameState) {
    this.players = players(state)
    this.time = state.tick/tickRate
    // Abas em segundo plano continuam recebendo patches mesmo sem desenhar.
    this.ageEffects(this.time)
    this.disconnected = state.reason === 'disconnect'
    if (state.phase === 'ended') {
      this.winner = state.winner as Side
      this.reason = (state.reason || undefined) as Reason | undefined
    }
    this.zone = { control: [state.zone0, state.zone1], contested: state.zoneContested,
      holder: state.zoneHolder < 0 ? undefined : state.zoneHolder as Side }
    this.rocks = Array.from(state.rocks.values(),({id,x,y,radius})=>({kind:'rock',id,x,y,radius}))
    this.mines = Array.from(state.mines.values(),({id,x,y,radius,gold})=>({kind:'mine',id,x,y,radius,gold}))
    this.buildings = Array.from(state.buildings.values(),b=>({
      kind:'building', id:b.id, type:b.type as Structure, side:b.side as Side,
      x:b.x,y:b.y,radius:b.radius,hp:b.hp,maxHp:b.maxHp,progress:b.progress,
      damagedAt:b.damagedAt < 0 ? undefined : b.damagedAt,
      queue:Array.from(b.queue,(role,i)=>({role:role as Role,elapsed:i ? 0 : b.elapsed})),
      rally:b.rallyX < 0 ? undefined : {x:b.rallyX,y:b.rallyY}
    }))
    const previous = new Map(this.units.map(u=>[u.id,u]))
    this.elapsed = 0
    this.samples = []
    this.units = Array.from(state.units.values(),u=>{
      const side = u.side as Side, role = u.role as Role
      const from = previous.get(u.id) ?? u
      const unit: Unit = {
        kind:'unit',id:u.id,role,side,x:from.x,y:from.y,hp:u.hp,maxHp:u.maxHp,radius:u.radius,
        stats:troopStats(this.faction(side).units[role],role,this.players[side].era),
        facing:u.facing as Facing,strikeFacing:(u.strikeFacing || undefined) as Facing | undefined,
        walkDistance:u.walkDistance,moving:u.moving,cooldown:u.cooldown,cargo:u.cargo,order:order(u),path:[]
      }
      this.samples.push({unit,from:{x:from.x,y:from.y},to:{x:u.x,y:u.y}})
      return unit
    })
  }

  feedback({visuals,sounds}: Feedback) {
    for (const effect of visuals) this.born.set(effect,this.time-effect.age)
    this.effects.push(...visuals)
    for (const cue of sounds) this.onSound?.(cue)
  }

  private ageEffects(now: number) {
    this.effects = this.effects.filter(e=>{
      e.age = Math.max(e.age,now-this.born.get(e)!)
      return e.age < e.duration
    })
  }

  update(dt: number) {
    this.elapsed += dt*1000
    this.ageEffects(this.time+this.elapsed/1000)
    const t = Math.min(1,this.elapsed/patchMs)
    for (const {unit,from,to} of this.samples) {
      unit.x = from.x+(to.x-from.x)*t
      unit.y = from.y+(to.y-from.y)*t
    }
  }

  debugInfo() {
    const {roomId,sessionId,state,connection} = this.room
    return (connection.isOpen ? 'Conectado' : 'Desconectado')+' · Sala '+roomId+
      '\nP'+(this.side+1)+' · '+sessionId+' · Tick '+state.tick+
      '\nSincronizados · '+state.units.size+' unidades · '+state.buildings.size+' prédios'
  }

  command(group: Unit[], p: Point, obj?: ObjectOnMap) {
    if (!group.length || this.winner !== undefined) return
    const workerIds = group.filter(u=>u.role === 'worker').map(u=>u.id)
    if (obj && 'side' in obj && obj.side !== this.side) {
      send(this.room,{type:'ATTACK',unitIds:group.map(u=>u.id),targetEntityId:obj.id})
    } else if (obj?.kind === 'mine' && workerIds.length) {
      send(this.room,{type:'GATHER',workerIds,mineId:obj.id})
    } else if (obj?.kind === 'building' && needsWork(obj) && workerIds.length) {
      send(this.room,{type:'RESUME_BUILD',workerId:workerIds[0],buildingId:obj.id})
    } else {
      send(this.room,{type:'MOVE',unitIds:group.map(u=>u.id),targetX:p.x,targetY:p.y})
    }
  }

  build(worker: Unit, p: Point, buildingType: Buildable) {
    if (!this.validSite(p,buildingType)) return false
    send(this.room,{type:'BUILD',workerId:worker.id,buildingType,x:p.x,y:p.y})
    return true
  }

  enqueue(b: Building, unitType: Role) {
    send(this.room,{type:'TRAIN_UNIT',buildingId:b.id,unitType})
    return true
  }

  dequeue(b: Building, index: number) {
    send(this.room,{type:'CANCEL_UNIT',buildingId:b.id,index})
    return true
  }

  setRally(b: Building, p: Point) {
    send(this.room,{type:'SET_RALLY',buildingId:b.id,x:p.x,y:p.y})
    return true
  }

  advanceEra(home: Building) {
    send(this.room,{type:'ADVANCE_ERA',buildingId:home.id})
    return true
  }
}
