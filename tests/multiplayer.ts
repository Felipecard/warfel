import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { matchMaker } from '@colyseus/core'
import { Client } from '@colyseus/sdk'
import { createServer } from '../server/app'
import { economy, buildings, world } from '../src/config/rules'
import { distance } from '../src/game/movement'
import { OnlineMatch, send, type DuelRoom } from '../src/online/OnlineMatch'
import { roomName, type Feedback } from '../src/shared/protocol'
import type { GameState } from '../src/shared/state'

async function until(label: string, check: ()=>boolean, timeout = 5000) {
  const end = Date.now()+timeout
  while (!check()) {
    if (Date.now()>end) throw Error('Tempo esgotado · '+label)
    await delay(20)
  }
}

function observe(room: DuelRoom) {
  const notices: string[] = []
  const visuals: string[] = []
  room.reconnection.enabled = false
  room.onMessage('notice',(text:string)=>notices.push(text))
  room.onMessage('feedback',({visuals:effects}:Feedback)=>visuals.push(...effects.map(e=>e.type)))
  return {room,notices,visuals}
}

async function main() {
  assert.notEqual(process.env.NODE_ENV,'production','Use ambiente de teste ou desenvolvimento.')
  const server = createServer()
  await server.listen(0,'127.0.0.1')
  const address = server.transport.server!.address()
  assert(address && typeof address !== 'string')
  const url = 'http://127.0.0.1:'+address.port
  const create = async ()=>observe(await new Client(url).create<GameState>(roomName))
  const join = async (id:string)=>observe(await new Client(url).joinById<GameState>(id))
  try {
    assert.deepEqual(await (await fetch(url+'/health')).json(),{status:'ok'})
    await assert.rejects(join('ausente'),/not found|does not exist/i)
    const {room:first,notices,visuals:ownEffects} = await create()
    const {room:visitor} = await join(first.roomId)
    await until('dois no lobby',()=>first.state?.players?.size===2)
    await assert.rejects(join(first.roomId),/locked|full/i)
    send(first,{type:'READY',ready:true})
    await until('pronto',()=>first.state.players.get(first.sessionId)!.ready)
    await visitor.leave()
    await until('vaga liberada',()=>first.state.players.size===1 && !first.state.players.get(first.sessionId)!.ready)
    const {room:second,visuals:otherEffects} = await join(first.roomId)
    for (const room of [first,second]) {
      send(room,{type:'SELECT_FACTION',faction:'elves'})
      send(room,{type:'READY',ready:true})
    }
    await until('espelho',()=>[first,second].every(r=>r.state?.phase==='playing'))
    assert([...first.state.players.values()].every(p=>p.faction==='elves'))
    const model = new OnlineMatch(first)
    const home = model.home(0)!, enemy = model.home(1)!
    const workerId = model.units[0].id
    const enemyId = model.units.find(u=>u.side===1)!.id
    const move = {type:'MOVE',unitIds:[workerId],targetX:500,targetY:800}
    const build = {type:'BUILD',workerId,buildingType:'military',x:620,y:715}
    const train = {type:'TRAIN_UNIT',buildingId:home.id,unitType:'worker'}
    const invalid = [
      {...move,unitIds:[enemyId]}, {...move,unitIds:[workerId,enemyId]}, {...move,unitIds:[99999]},
      {...move,targetX:-1}, {...move,hp:99999}, {...move,gold:99999}, {type:'SPAWN'},
      {...train,buildingId:enemy.id}, {...train,unitType:'ranged'},
      {...build,workerId:enemyId}, {...build,x:home.x,y:home.y}, {...build,x:1},
      {type:'ATTACK',unitIds:[workerId],targetEntityId:99999},
      {type:'GATHER',workerIds:[workerId],mineId:99999}
    ]
    for (const raw of invalid) first.send('command',raw)
    await until('comandos inválidos',()=>notices.length===invalid.length)
    assert([...first.state.units.values()].every(u=>u.order==='idle' && u.hp===u.maxHp))
    assert([...first.state.players.values()].every(p=>p.gold===economy.gold))
    send(first,{type:'ADVANCE_ERA',buildingId:home.id})
    await until('gastou o ouro',()=>first.state.players.get(first.sessionId)!.gold===0)
    first.send('command',train)
    first.send('command',build)
    await until('sem recursos',()=>notices.length===invalid.length+2)
    assert.equal(first.state.buildings.size,2)
    assert.equal(first.state.buildings.get(String(home.id))!.queue.length,0)
    assert.equal(first.state.players.get(first.sessionId)!.gold,0)
    console.log('OK · lobby, lotação, reposição, facções iguais, propriedade, dados inválidos e ouro')

    first.onStateChange(state=>model.sync(state))
    for (const ms of [50,100,200]) {
      server.simulateLatency(ms)
      const goal = {x:500+ms,y:800}
      const unit = ()=>model.units.find(u=>u.id===workerId)!
      const old = unit().x
      model.command([unit()],goal)
      assert.equal(unit().x,old)
      await until('ordem de movimento',()=>unit().moving)
      const before = unit().x
      const sample = first.state.units.get(String(workerId))!
      model.update(.032)
      assert(Math.abs(unit().x-sample.x)<Math.abs(before-sample.x))
      await until('destino '+ms,()=>{
        model.update(.08)
        return [first,second].every(r=>{
          const u = r.state.units.get(String(workerId))!
          return u.order==='idle' && distance(u,goal)<3
        }) && distance(unit(),goal)<3
      },7500)
    }
    server.simulateLatency(0)
    assert(ownEffects.includes('move') && !otherEffects.includes('move'))
    second.connection.close()
    await until('desconexão',()=>model.winner===0 && model.disconnected)
    await first.leave()
    console.log('OK · interpolação, movimento a 50/100/200 ms e desconexão')

    const a = await create(), b = await join(a.room.roomId)
    const pair = [a.room,b.room]
    const both = (check:(s:GameState)=>boolean)=>pair.every(r=>!!r.state && check(r.state))
    const source = matchMaker.getLocalRoomById(a.room.roomId).state as GameState
    for (const [side,r] of pair.entries()) {
      send(r,{type:'SELECT_FACTION',faction:side?'orcs':'humans'})
      send(r,{type:'READY',ready:true})
    }
    await until('início',()=>both(s=>s.phase==='playing' && s.units.size===8 && s.buildings.size===2))
    const views = pair.map(r=>new OnlineMatch(r))
    for (const [side,r] of pair.entries()) {
      const view = views[side]
      r.onStateChange(s=>view.sync(s))
      assert.equal(view.side,side)
      assert.equal(view.players[side].gold,500)
      assert.equal(view.mines.length,3)
      const workers = view.units.filter(u=>u.side===side)
      assert.equal(workers.length,4)
      assert.equal(view.home(view.side)?.x,side?world.width-world.home.x:world.home.x)
      const mine = view.mines[side]
      view.command([workers[0]],mine,mine)
      const point = (x:number,y:number)=>side ? {x:world.width-x,y:world.height-y} : {x,y}
      assert(view.build(workers[1],point(620,715),'military'))
      assert(view.build(workers[2],point(680,510),'archery'))
    }
    await until('obras',()=>both(s=>s.buildings.size===6 && [...s.buildings.values()].every(b=>b.progress>0)))
    const site = views[0].buildings.find(b=>b.type==='military')!
    assert(site.progress<1)
    views[0].enqueue(site,'melee')
    await until('prédio incompleto',()=>a.notices.length===1)
    await until('transporte',()=>both(s=>[...s.units.values()].some(u=>u.cargo>0)))
    const afterBuild = economy.gold-buildings.military.cost-buildings.archery.cost
    await until('depósito',()=>both(s=>pair.every(r=>{
      const gold = s.players.get(r.sessionId)!.gold
      return gold>afterBuild && gold===source.players.get(r.sessionId)!.gold
    })),10000)
    assert(both(s=>[...s.mines.values()].filter(m=>m.gold<economy.mineGold).length===2))
    await until('treinamento disponível',()=>both(s=>[...s.buildings.values()].every(b=>b.progress===1) &&
      s.players.get(a.room.sessionId)!.gold>=225),20000)
    for (const view of views) {
      for (const b of view.buildings.filter(b=>b.side===view.side && b.type!=='main')) {
        view.enqueue(b,b.type==='military'?'melee':'ranged')
      }
    }
    await until('filas',()=>both(s=>[...s.buildings.values()].filter(b=>b.queue.length===1 && b.elapsed>0).length===4))
    await until('soldados',()=>both(s=>s.units.size===12),18000)
    for (const view of views) {
      for (const side of [0,1]) {
        assert.deepEqual(view.units.filter(u=>u.side===side && u.role!=='worker').map(u=>u.role).sort(),['melee','ranged'])
      }
    }
    console.log('OK · coleta, depósito, obras, filas e duas tropas de cada lado')
    const [left,right] = views
    const troops = (v:OnlineMatch)=>v.units.filter(u=>u.side===v.side && u.role!=='worker')
    right.command(troops(right),{x:1840,y:150})
    const victim = right.units.filter(u=>u.side===1 && u.role==='worker')[3]
    const key = String(victim.id)
    const bad = [99999,left.home(0)!.id]
    for (const targetEntityId of bad) send(a.room,{type:'ATTACK',unitIds:[troops(left)[0].id],targetEntityId})
    await until('alvos inválidos',()=>a.notices.length===3)
    left.command(troops(left),victim,victim)
    await until('dano igual',()=>both(s=>{
      const u = s.units.get(key)
      return !!u && u.hp<u.maxHp && u.hp===source.units.get(key)?.hp
    }),30000)
    await until('morte',()=>both(s=>!s.units.has(key)) && [a,b].every(p=>p.visuals.includes('death')))
    const target = left.home(1)!
    left.command(troops(left),target,target)
    await until('fim da partida',()=>both(s=>s.phase==='ended'),90000)
    assert(both(s=>s.reason==='destroyed' && s.winner===0 && !s.buildings.has(String(target.id))))
    assert.equal(left.winner,left.side)
    assert.notEqual(right.winner,right.side)
    await Promise.all(pair.map(r=>r.leave()))
    console.log('OK · combate, morte, destruição, vitória e derrota')
  } finally {
    await server.gracefullyShutdown(false)
  }
}
main().catch(error=>{ console.error(error); process.exitCode=1 })
