import type { Match } from '../src/game/match'
import type { Side, Unit } from '../src/game/types'
import type { PlayCommand } from '../src/shared/protocol'
import { inside } from '../src/game/movement'
import { needsWork } from '../src/game/economy'

const invalid = 'Ordem inválida.'
export function execute(game: Match, side: Side, cmd: PlayCommand): string | void {
  if (game.winner !== undefined) return invalid
  const own = (id: number) => game.units.find(u => u.id === id && u.side === side && u.hp > 0)
  const building = (id: number) => game.buildings.find(b => b.id === id && b.side === side && b.hp > 0)
  switch (cmd.type) {
    case 'BUILD': {
      const worker = own(cmd.workerId)
      if (!worker || worker.role !== 'worker') return invalid
      if (!game.build(worker,{x:cmd.x,y:cmd.y},cmd.buildingType)) return 'Local inválido ou ouro insuficiente.'
      return
    }
    case 'RESUME_BUILD': {
      const worker = own(cmd.workerId), site = building(cmd.buildingId)
      if (!worker || worker.role !== 'worker' || !site || !needsWork(site)) return invalid
      return game.command([worker],site,site)
    }
    case 'ADVANCE_ERA': {
      const home = building(cmd.buildingId)
      if (!home || !game.advanceEra(home)) return 'Não é possível avançar de era agora.'
      return
    }
    case 'CANCEL_UNIT': {
      const site = building(cmd.buildingId)
      if (!site || !game.dequeue(site,cmd.index)) return invalid
      return
    }
    case 'SET_RALLY': {
      const site = building(cmd.buildingId)
      if (!site || !game.setRally(site,{x:cmd.x,y:cmd.y})) return invalid
      return
    }
    case 'TRAIN_UNIT': {
      const site = building(cmd.buildingId)
      if (!site || !game.enqueue(site,cmd.unitType)) {
        return game.population(side).free ? 'Treinamento inválido ou ouro insuficiente.' : 'Sem vagas. Construa uma casa.'
      }
      return
    }
  }
  const ids = cmd.type === 'GATHER' ? cmd.workerIds : cmd.unitIds
  const group: Unit[] = []
  for (const id of ids) {
    const u = own(id)
    if (!u) return invalid
    group.push(u)
  }
  switch (cmd.type) {
    case 'MOVE': {
      const goal = {x:cmd.targetX,y:cmd.targetY}
      if (!inside(goal,0)) return 'Destino fora do mapa.'
      return game.command(group,goal)
    }
    case 'ATTACK': {
      const target = game.target(cmd.targetEntityId)
      if (!target || target.hp <= 0 || target.side === side) return invalid
      return game.command(group,target,target)
    }
    case 'GATHER': {
      const mine = game.mines.find(m=>m.id === cmd.mineId)
      if (!mine || group.some(u=>u.role !== 'worker')) return invalid
      if (mine.gold <= 0) return 'Mina esgotada.'
      return game.command(group,mine,mine)
    }
  }
}
