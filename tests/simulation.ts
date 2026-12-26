import { portrait, unitFrame } from '../src/view/actors'
import { directionalLook } from '../src/view/directionalSprites'
import { buildingArt } from '../src/view/structures'
import { matchArt, unitArt, visualRadius } from '../src/view/unitArt'
import { fallPose } from '../src/view/aftermath'
import { damaged } from '../src/game/combat'
import { miningContact, miningPhase } from '../src/game/economy'
import { Match } from '../src/game/match'
import { buildings, economy, rules, world } from '../src/config/rules'
import { factionIds } from '../src/config/factions'
import { distance } from '../src/game/movement'

function check(ok: boolean, label: string) {
  if (!ok) throw Error(label)
}
function advance(game: Match, seconds: number) {
  for (let i = 0; i < seconds / rules.step && game.winner === undefined; i++) game.step()
}
for (const faction of factionIds) {
  const game = new Match(faction, 'humans')
  const home = game.home(0)!
  const trained: number[] = []
  game.onUnitEvent = (event,unit) => {
    if (event === 'trained' && unit.side === 0) trained.push(unit.id)
  }
  const workers = game.units.filter(u => u.side === 0)
  const mine = game.mines[0]
  check(workers.length === 4 && game.players[0].gold === 500, 'Início')
  check(game.population(0).limit === 7 && game.population(0).free === 3, 'População inicial')
  game.command(workers, mine, mine)
  advance(game, 4)
  check(workers.some(w => w.cargo === 10) && game.players[0].gold === 500, 'Transporte físico')
  advance(game, 6)
  check(game.players[0].gold >= 540, 'Depósito')
  check(game.enqueue(home, 'worker'), 'Produção de operário')
  check(!trained.length,'Entrar na fila não conclui treinamento')
  advance(game, 9)
  const builder = game.units.filter(u => u.side === 0)[4]
  check(trained.length === 1 && trained[0] === builder.id,'Aviso ao sair do castelo')
  check(!game.build(builder, world.home,'archery'), 'Local ocupado')
  check(game.build(builder, { x: 620, y: 740 },'military'), 'Construção')
  check(!game.build(workers[0], { x: 620, y: 740 },'archery'), 'Fundação ocupada')
  check(game.build(workers[0], { x: 675, y: 535 },'archery'), 'Campo de tiro')
  const fort = game.buildings.find(b => b.side === 0 && b.type === 'military')!
  const range = game.buildings.find(b => b.side === 0 && b.type === 'archery')!
  check(!game.enqueue(fort, 'melee') && !game.enqueue(range,'ranged'), 'Fundação')
  advance(game, 16)
  check(fort.progress === 1 && range.progress === 1, 'Conclusão')
  const gold = game.players[0].gold
  check(!game.enqueue(fort,'ranged') && !game.enqueue(range,'melee') && !game.enqueue(home,'ranged') &&
    !game.enqueue(range,'worker') && game.players[0].gold === gold, 'Produção exclusiva sem cobrança indevida')
  check(game.enqueue(fort, 'melee') && game.enqueue(range, 'ranged'), 'Filas independentes')
  const balance = game.players[0].gold
  check(game.population(0).reserved === 2 && !game.enqueue(home,'worker') &&
    game.players[0].gold === balance, 'As três filas compartilham as últimas vagas')
  advance(game, 1)
  check(fort.queue[0].elapsed > 0 && range.queue[0].elapsed > 0,'Treinamento simultâneo')
  advance(game, 18)
  const troops = game.units.filter(u => u.side === 0 && u.role !== 'worker')
  check(troops.length === 2, 'Treinamento')
  check(trained.length === 3 && troops.every(u => trained.includes(u.id)),'Um aviso por unidade pronta')
  game.command(troops, { x: 1300, y: 660 })
  for (let i = 0; i < 12 / rules.step; i++) {
    game.step()
    for (const u of troops) check(game.obstacles.every(b => distance(u,b) >= u.radius + b.radius - 0.01), 'Colisão')
  }
  check(troops.every(u => u.x > 1250), 'Desvio da mina central')
  const enemy = game.home(1)!
  game.command(troops, enemy, enemy)
  advance(game, 6)
  check(troops.some(u => u.cooldown > 0), 'Combate')
  console.log(faction, 'economia, construção, fila, movimento e ataque OK')
}
for (const enemy of factionIds) {
  const game = new Match('humans', enemy)
  advance(game, 240)
  console.log(enemy, game.ai!.waves, game.time, game.winner, game.players[1].gold)
  check(game.ai!.waves >= 1 && game.winner === 1, 'IA deve vencer sem defesa')
  check(game.population(1).limit >= 17, 'A IA constrói várias casas para formar seu exército')
  check(game.buildings.some(b => b.side === 1 && b.type === 'archery' && b.progress === 1),'IA constrói campo de tiro')
}
// Sem IA: o teste cobre a regra de vitória, não a defesa da base.
const end = new Match('elves', 'orcs', false)
const base = end.home(1)!
const soldier = end.addUnit(0,'melee',{ x: base.x, y: base.y + buildings.main.radius + 18 })
end.command([soldier],base,base)
advance(end,70)
check(end.winner === 0 && !end.home(1), 'Vitória')
const last = new Match('humans','orcs')
last.mines[0].gold = 3
last.command([last.units[0]], last.mines[0], last.mines[0])
advance(last, 15)
check(last.players[0].gold === economy.gold + 3 && last.units[0].order.type === 'idle', 'Mina finita')

// IA no Fácil: o teste cobre a produção até a vitória; nos outros níveis a IA defende a base.
const rush = new Match('orcs', 'elves', true, 'easy')
const miners = rush.units.filter(u => u.side === 0)
rush.command(miners, rush.mines[0], rush.mines[0])
const town = rush.home(0)!
rush.enqueue(town, 'worker')
advance(rush,9)
const mason = rush.units.filter(u => u.side === 0)[4]
check(rush.build(mason,{x:620,y:645},'military'),'Obra da ofensiva')
check(rush.build(miners[0],{x:445,y:830},'archery'),'Campo da ofensiva')
advance(rush,14)
const tent = rush.buildings.find(b => b.side === 0 && b.type === 'military')!
const camp = rush.buildings.find(b => b.side === 0 && b.type === 'archery')!
rush.command([mason,miners[0]],rush.mines[0],rush.mines[0])
const { melee, ranged } = rush.faction(0).units
function saveGold(cost: number) {
  for (let s=0;s<37 && rush.players[0].gold < cost;s++) advance(rush,1)
}
for (let i = 0; i < 5; i++) {
  if (i === 0 || i === 3) {
    saveGold(buildings.house.cost)
    check(rush.build(mason,{x:i === 0 ? 280 : 175,y:475},'house'),'Casa da ofensiva')
  }
  saveGold(melee.cost+ranged.cost)
  check(rush.enqueue(tent,'melee') && rush.enqueue(camp,'ranged'),'Filas da ofensiva')
  advance(rush,Math.max(melee.time,ranged.time)+rules.step)
  if (i === 0 || i === 3) rush.command([mason],rush.mines[0],rush.mines[0])
}
check(rush.population(0).limit === 17 && rush.population(0).used === 15, 'Expansão com duas casas')
const army = rush.units.filter(u => u.side === 0 && u.role !== 'worker')
const goal = rush.home(1)!
rush.command(army, { x: 1700, y: 1130 })
advance(rush, 14)
rush.command(army,goal,goal)
advance(rush,45)
console.log('Ofensiva',rush.winner,army.length,goal.hp, rush.time)
check(rush.winner === 0, 'Vitória sem criar tropas diretamente')

const village = new Match('humans','elves')
const castle = village.home(0)!
const peasant = village.units[0]
const houseEvents: string[] = []
village.onBuildingEvent = (event,b) => {
  if (!b.side && b.type === 'house') houseEvents.push(event)
}
for (let i=0;i<3;i++) check(village.enqueue(castle,'worker'),'Reserva inicial')
check(!village.enqueue(castle,'worker') && village.players[0].gold === 350,'Sem vaga, sem cobrança')
check(village.build(peasant,{x:280,y:475},'house'),'Fundação da casa')
const house = village.buildings.find(b => b.side === 0 && b.type === 'house')!
check(house.hp < house.maxHp/2 && !damaged(house),'Fundação sem dano visual')
advance(village,4)
check(!houseEvents.length,'Sem aviso de conclusão enquanto a obra está em andamento')
check(house.progress > 0 && house.progress < 1 && village.population(0).limit === 7 &&
  !village.enqueue(castle,'worker'), 'Casa em obras ainda não libera vagas')
advance(village,22)
check(village.population(0).limit === 12 && village.population(0).used === 7 &&
  !village.enqueue(house,'worker'), 'Casa pronta libera vagas e não treina tropas')
check(village.enqueue(castle,'worker'),'Oitavo habitante')
house.hp = house.maxHp/2 + 1
village.step()
check(houseEvents.join() === 'completed','Aviso único de conclusão e nenhum de dano acima de 50%')
check(!damaged(house),'Casa intacta acima da metade da vida')
house.hp--
check(damaged(house) && village.population(0).limit === 12,'Casa danificada ainda abriga moradores')
advance(village,2)
check(houseEvents.join() === 'completed,damaged','Aviso único ao chegar a 50% de vida')
const paid = village.players[0].gold
const elapsed = castle.queue[0].elapsed
house.hp = 0
village.step()
check(village.effects.some(e => e.type === 'collapse' && e.radius === house.radius),'Destruição da casa')
check(houseEvents.join() === 'completed,damaged,destroyed','Desabamento ao perder a casa')
advance(village,9)
check(village.population(0).limit === 7 && village.population(0).used === 7 &&
  castle.queue[0].elapsed === elapsed && village.players[0].gold === paid, 'Fila preservada após perder casa')
village.units[1].hp = 0
advance(village,7)
check(village.population(0).used === 7 && !castle.queue.length &&
  village.players[0].gold === paid, 'Uma baixa libera vaga e retoma a produção')
check(village.build(peasant,{x:170,y:475},'house'),'Reposição da casa')
advance(village,10)
check(village.enqueue(castle,'worker'),'Nova vaga após reconstrução')
advance(village,9)
village.buildings.find(b => b.side === 0 && b.type === 'house')!.hp = 0
village.step()
check(village.population(0).used === 8 && village.population(0).free === 0 &&
  !village.enqueue(castle,'worker'), 'Exceder o limite não elimina habitantes')
console.log('Casas, reservas, destruição e retomada da produção OK')

const resume = new Match('humans','orcs')
const [first, second] = resume.units
resume.build(first, {x:620,y:645},'archery')
advance(resume,5)
const site = resume.buildings.find(b => b.type === 'archery' && !b.side)!
const partial = site.progress
resume.command([first], {x:320,y:820})
advance(resume,2)
check(partial > 0 && site.progress === partial, 'Obra interrompida')
resume.command([second], site, site)
advance(resume,12)
check(site.progress === 1 && resume.players[0].gold === 350, 'Retomada sem novo pagamento')

const cleanup = new Match('humans','elves')
const deaths: number[] = []
cleanup.onUnitEvent = (event,u) => {
  if (event === 'death') deaths.push(u.id)
}
const fighter = cleanup.addUnit(0,'melee',{ x: 1000, y: 500 })
const victim = cleanup.addUnit(1,'ranged',{ x: 1032, y: 500 })
const usedBefore = cleanup.population(1).used
victim.hp = 1
cleanup.step()
check(!cleanup.target(victim.id) && fighter.order.type === 'idle','Autoataque e remoção de alvo morto')
const body = cleanup.effects.find(e => e.type === 'death')
if (!body || body.type !== 'death') throw Error('Faltou a animação de queda')
check(body.side === 1 && body.role === victim.role && body.x === victim.x && body.y === victim.y &&
  cleanup.population(1).used === usedBefore-1 && !cleanup.objects.includes(victim),'Corpo fora da simulação')
check([0,.16,.31,.46].every((age,i) => fallPose({...body,age}).frame === 8+i),'Quatro poses do arqueiro')
const finalStrike = unitFrame(fighter)
advance(cleanup,.4)
check(unitFrame(fighter) !== finalStrike && fighter.facing === 'right','Pose do golpe fatal')
advance(cleanup,5)
check(cleanup.effects.includes(body) && fallPose(body).alpha === 1,'Corpo permanece no chão')
advance(cleanup,.6)
check(fallPose(body).alpha > 0 && fallPose(body).alpha < 1,'Corpo desaparece gradualmente')
advance(cleanup,.5)
check(!cleanup.effects.includes(body),'Remoção do corpo após o efeito')
check(deaths.length === 1 && deaths[0] === victim.id,'Som de morte apenas no início da queda')
const damagedFrames = factionIds.flatMap(faction => (['main','house','military','archery'] as const)
  .map(type => buildingArt(3,faction,type,true).index))
check(new Set(damagedFrames).size === 12,'Arte de dano própria por construção e facção')
console.log('Vitória, mina esgotada, retomada de obra e remoção de alvo OK')

const orders = new Match('orcs','humans')
const crew = orders.units.filter(u => u.side === 0)
const voices: number[] = []
orders.onUnitEvent = (event,u) => {
  if (event === 'workerOrder' && u.side === 0) voices.push(u.id)
}
orders.command(crew,orders.home(1)!,orders.home(1))
orders.build(crew[0],orders.home(0)!,'house')
orders.command([orders.addUnit(0,'melee',{x:400,y:500})],{x:430,y:520})
check(!voices.length,'Sem resposta de operários a comandos inválidos ou de soldados')
orders.command(crew,{x:445,y:670})
orders.command(crew,orders.mines[0],orders.mines[0])
orders.build(crew[1],{x:280,y:475},'house')
const worksite = orders.buildings.find(b => b.type === 'house')!
orders.command([crew[2]],worksite,worksite)
advance(orders,8)
check(voices.join() === [crew[0].id,crew[0].id,crew[1].id,crew[2].id].join(),
  'Uma resposta por ordem de movimento, coleta, construção ou retomada')
console.log('Ordens de operários, dano, desabamento e morte OK')

for (const faction of factionIds) {
  for (const role of ['worker','melee','ranged'] as const) {
    const match = new Match(faction, 'orcs')
    const u = match.addUnit(0,role,{x:300,y:280})
    const poses = new Set<number>()
    for (const [direction,x,y] of [
      ['up',300,130],['right',450,130],['down',450,280],['left',300,280]
    ] as const) {
      match.command([u],{x,y})
      const frames = new Set<number>()
      for (let i=0;i<30;i++) {
        match.step()
        check(u.moving && u.facing === direction, 'Direção do movimento')
        check(unitFrame(u,match.time) === unitFrame(u),'Respiração suspensa durante a caminhada')
        frames.add(unitFrame(u))
      }
      check(frames.size>1 && frames.size<=24, 'Caminhada acompanha o deslocamento entre ticks')
      advance(match,1)
      check(!u.moving && !u.walkDistance && u.facing === direction, 'Parada e orientação')
      check(!frames.has(unitFrame(u)), 'Pose parada')
      const cycle = Array.from({length: 150}, (_,i) => unitFrame(u,match.time+i*rules.step))
      check(new Set(cycle).size === 13 && cycle.includes(unitFrame(u)) &&
        cycle.every(frame => !frames.has(frame)), 'Ciclo de respiração independente da caminhada')
      check(cycle.some((frame,i) => frame !== unitFrame({...u,id:u.id+1},match.time+i*rules.step)),
        'Unidades em repouso respiram em ritmos diferentes')
      poses.add(unitFrame(u))
    }
    check(poses.size === 4, 'Quatro orientações independentes')
  }
}
console.log('Caminhada, parada e respiração nas quatro direções básicas OK')

for (const faction of factionIds) {
  const game = new Match(faction,'orcs',false)
  const frames = new Set<number>()
  for (const role of ['worker','melee','ranged'] as const) {
    const u = game.addUnit(0,role,{x:900,y:300})
    for (let view=0;view<8;view++) {
      const dx = Math.sin(view*Math.PI/4), dy = Math.cos(view*Math.PI/4)
      const moving = {...u,moving:true}
      const look = directionalLook(moving,{x:u.x-dx,y:u.y-dy,view:0})
      check(look.view===view && directionalLook(u,look).view===view,'Unidade mantém a direção ao parar')
      check(directionalLook(u,undefined,{x:u.x+dx,y:u.y+dy}).view===view,'Unidade se orienta para o alvo')
      const rest = unitFrame(u,undefined,view)
      if (!view) check(rest===portrait(role),'Retrato de frente')
      const walk = new Set(Array.from({length:48},(_,walkDistance)=>
        unitFrame({...moving,walkDistance},0,view)))
      check(walk.size===24 && !walk.has(rest),'Passada completa')
      const breathing = new Set(Array.from({length:150},(_,i)=>unitFrame(u,i*rules.step,view)))
      check(breathing.size===13 && breathing.has(rest),'Respiração nas oito direções')
      if (role!=='worker') {
        const strike = {...u,strikeFacing:'left' as const,cooldown:u.stats.interval}
        check(unitFrame(strike,0,view)===rest+28,'Impacto na direção do ataque')
      } else {
        const mining = {type:'gather',mine:game.mines[0].id,phase:'mining'} as const
        const miningFrames = [0,.24,.43,miningContact+.001,.86].map(phase=>{
          const order = {...mining,time:phase*economy.gatherTime/3}
          return unitFrame({...u,order},0,view)-rest
        })
        check(miningFrames.join(',')==='25,26,27,28,29','Cinco poses de mineração em cada direção do operário')
      }
      for (const frame of [...walk,...breathing]) frames.add(frame)
    }
  }
  check(frames.size===3*8*37,'As orientações e funções usam quadros independentes')
}

for (const faction of factionIds) for (const role of ['melee','ranged'] as const) {
  const game = new Match(faction,'elves',false)
  const view = 2
  const enemy = game.addUnit(1,'worker',{x:1100,y:310})
  const u = game.addUnit(0,role,{x:780,y:310})
  const rest = unitFrame(u,undefined,view)
  game.order(u,{type:'attack',target:enemy.id})
  const poses: number[] = []
  let hits = 0
  for (let i=0;i<7/rules.step && poses.length<10;i++) {
    const hp = enemy.hp
    game.step()
    const gap = distance(u,enemy)-u.radius-enemy.radius-u.stats.range
    const frame = unitFrame(u,game.time,view,Math.max(0,gap/u.stats.speed))-rest
    if (frame>=25 && frame<=29 && frame!==poses.at(-1)) poses.push(frame)
    if (hp>enemy.hp) {
      check(frame===28,'O contato da arma ou a soltura da flecha coincide com o dano')
      hits++
    }
  }
  check(hits===2 && poses.join(',')==='25,26,27,28,29,25,26,27,28,29',
    'Preparação, impacto e finalização em dois ataques consecutivos')
}
console.log('Humanos, elfos e orcs em oito direções, caminhada, repouso e ações OK')

for (const faction of factionIds) {
  const actions = new Set<number>()
  for (const [direction,dx,dy] of [
    ['up',0,-1],['right',1,0],['down',0,1],['left',-1,0]
  ] as const) {
    const match = new Match(faction,'orcs')
    const mine = match.mines[0]
    const worker = match.addUnit(0,'worker',{ x: mine.x-dx*72, y: mine.y-dy*72 })
    worker.facing = direction
    const rest = unitFrame(worker)
    let impacts = 0
    match.onUnitEvent = (event,u) => {
      if (event !== 'pickaxe' || u !== worker) return
      const phase = miningPhase(u)
      check(phase !== undefined && phase >= miningContact &&
        phase < miningContact + rules.step * 3 / economy.gatherTime,'Som sincronizado com a faísca')
      const view = directionalLook(u,undefined,mine).view
      check(unitFrame(u,match.time,view)===unitFrame({...u,order:{type:'idle'}},undefined,view)+28,
        'A picareta toca o chão no instante do som')
      impacts++
    }
    match.command([worker],mine,mine)
    let strikes = 0, active = false
    for (let i=0;i<70 && !worker.cargo;i++) {
      match.step()
      check(unitFrame(worker,match.time) === unitFrame(worker),'Respiração suspensa durante a coleta')
      const mining = unitFrame(worker) === rest+28
      if (mining && !active) {
        check(worker.facing === direction && !worker.moving,'Mineração de frente para a mina')
        actions.add(unitFrame(worker))
        strikes++
      }
      active = mining
    }
    check(strikes === 3 && !active && worker.cargo === economy.capacity,'Picaretadas e fim da coleta')
    check(impacts === strikes,'Um som de picareta por golpe')
    for (const role of ['melee','ranged'] as const) {
      const game = new Match(faction,'orcs')
      const base = game.home(1)!
      const u = game.addUnit(0,role,{x:base.x-dx*320,y:base.y-dy*320})
      const strikesAt: number[] = []
      game.onUnitEvent = (event,unit) => {
        if (event === 'attack' && unit === u) strikesAt.push(game.time)
      }
      u.facing = direction
      const idle = unitFrame(u)
      const walking = new Set<number>()
      game.command([u],base,base)
      for (let i=0;i<120 && base.hp === base.maxHp;i++) {
        game.step()
        if (u.moving) walking.add(unitFrame(u))
      }
      const strike = unitFrame(u)
      check(unitFrame(u,game.time) === strike,'O ataque tem prioridade sobre a respiração')
      check(walking.size > 0 && !walking.has(strike) && strike !== idle,'Aproximação e ataque')
      check(base.hp === base.maxHp-u.stats.damage && u.facing === direction,'Dano e orientação')
      check(strikesAt.length === 1 && strikesAt[0] === game.time,'Somente um aviso no instante do ataque')
      check(game.effects.some(e => e.type === (role === 'melee' ? 'hit' : 'shot') && !e.age),'Efeito sincronizado')
      actions.add(strike)
      advance(game,.4)
      check(unitFrame(u) === idle && u.cooldown > 0,'Recuperação entre ataques')
      for (let i=0;i<60 && unitFrame(u) === idle;i++) game.step()
      check(unitFrame(u) === strike && base.hp === base.maxHp-2*u.stats.damage,'Segundo ataque')
      check(strikesAt.length === 2 && strikesAt[1] === game.time,'Aviso no segundo ataque')
      game.command([u],world.centerGold)
      game.step()
      check(u.moving && unitFrame(u) !== strike,'Interrupção do ataque')
    }
  }
  check(actions.size === 12,'Uma pose de ação por unidade e direção')
  console.log(faction,'mineração, ataques e mudanças de ordem OK')
}

check([...matchArt(['humans','humans'])].join() === 'humans1,humans2,humans',
  'As três eras humanas compartilham as folhas nos duelos entre humanos')
check([...matchArt(['orcs','elves'])].join() === 'orcs1,orcs2,orcs,elves','Orcs em três eras e elfos com a arte original')
check(matchArt(['orcs','orcs']).size===3 && matchArt(['humans','orcs']).size===6,
  'Cada conjunto de sprites é carregado uma vez por partida')
for (const faction of factionIds) {
  const match = new Match(faction,faction)
  const home = match.home(0)!, player = match.players[0]
  const worker = match.units[0]
  const melee = match.addUnit(0,'melee',{x:290,y:790})
  const ranged = match.addUnit(0,'ranged',{x:390,y:790})
  const opponent = match.addUnit(1,'melee',{x:1800,y:790})
  const sizes = [worker,melee,ranged].map(u=>visualRadius(faction,u.radius))
  check(faction==='elves' ? sizes.join() === [worker.radius,melee.radius,ranged.radius].join() : new Set(sizes).size===1,
    'Escala visual uniforme para humanos e orcs')
  const art = (u: typeof melee) => {
    const owner = match.players[u.side]
    return unitArt(owner.faction,owner.era)
  }
  const first = faction==='elves' ? faction : faction+'1'
  const second = faction==='elves' ? faction : faction+'2'
  const original = melee.stats
  const upgrades: number[] = []
  match.onBuildingEvent = (event,b) => {
    if (event === 'advanced' && b.side === 0) upgrades.push(player.era)
  }
  home.hp = home.maxHp/2
  melee.hp = melee.maxHp/4
  player.gold = 499
  check(player.era === 1 && !match.advanceEra(home) && player.gold === 499,'Ouro insuficiente para a Era II')
  player.gold = 500
  check(match.advanceEra(home) && player.gold === 0,'Avanço por 500 de ouro')
  player.gold = 2000
  check(!match.advanceEra(home) && player.gold === 2000,'Sem cobrança dupla durante o avanço')
  check(match.build(worker,{x:610,y:660},'military'),'Quartel antes da evolução')
  const hall = match.buildings.find(b => !b.side && b.type === 'military')!
  advance(match,16)
  check(match.enqueue(hall,'melee'),'Treino durante a transição')
  check(match.build(worker,{x:680,y:525},'house'),'Casa em obras antes da evolução')
  const house = match.buildings.find(b => !b.side && b.type === 'house')!
  advance(match,3)
  check(player.era === 1 && house.progress > 0 && house.progress < 1,'Sem bônus antecipado')
  check([worker,melee,ranged].every(u=>art(u)===first),'A arte aguarda a conclusão do avanço')
  const fallen = match.addUnit(0,'ranged',{x:490,y:790})
  fallen.hp = 0
  const progress = house.progress
  advance(match,1)
  check(player.era === 2 && !player.advancingUntil && upgrades.join() === '2','Conclusão da Era II')
  check([worker,melee,ranged].every(u=>art(u)===second) && art(opponent)===first,
    'Somente o dono da evolução recebe o novo equipamento')
  check(match.effects.some(e=>e.type==='death' && e.era===1 && e.x===fallen.x),
    'A queda conserva o equipamento da era anterior')
  check(home.maxHp === 1500 && home.hp === 750 && damaged(home),'Mantém danos e porcentagem de vida')
  check(house.maxHp === 360 && house.progress > progress && house.progress < 1 && hall.queue[0].elapsed > 3,
    'Avanço preserva construção e produção')
  check(melee.hp === melee.maxHp/4 && melee.stats.damage === Math.round(original.damage*1.2) &&
    ranged.stats.damage > match.faction(0).units.ranged.damage,'Tropas existentes melhoram sem curar')
  check(match.players[1].era === 1 && opponent.stats === original && opponent.maxHp === original.hp &&
    worker.hp === 50 && worker.maxHp === 50,'Outra equipe e operários sem bônus')
  check(!match.advanceEra(hall),'Só o centro da cidade evolui a base')
  advance(match,16)
  const recruit = match.units.find(u => !u.side && u.role === 'melee' && u !== melee)!
  check(art(recruit)===second,'Recruta treinado durante a evolução sai equipado para a Era II')
  check(recruit.maxHp === melee.maxHp && recruit.stats.damage === melee.stats.damage &&
    house.progress === 1 && Math.round(house.hp) === house.maxHp,'Novas unidades e obra concluída na Era II')
  player.gold = 999
  check(!match.advanceEra(home) && player.gold === 999,'Ouro insuficiente para a Era III')
  player.gold = 1000
  check(match.advanceEra(home) && player.gold === 0,'Avanço por 1000 de ouro')
  advance(match,35)
  player.gold = 3000
  check([worker,melee,ranged,recruit].every(u=>art(u)===faction) && art(opponent)===first,
    'Era III preserva as folhas originais e a era do oponente')
  check(player.era === 3 && upgrades.join() === '2,3' && !match.advanceEra(home) &&
    player.gold === 3000,'Era máxima sem nova cobrança')
  check(home.maxHp === 1750 && home.hp === 875 && melee.stats.damage === Math.round(original.damage*1.4) &&
    melee.maxHp === Math.round(original.hp*1.4) && melee.hp === melee.maxHp/4,'Bônus totais da Era III')
  check(match.build(worker,{x:190,y:483},'archery') && match.buildings[match.buildings.length-1].maxHp === 910,
    'Novo prédio recebe o bônus da Era III')
  check(match.addUnit(0,'ranged',{x:490,y:790}).stats.damage === ranged.stats.damage,'Nova tropa na Era III')
  for (const type of ['main','house','military','archery'] as const) {
    for (const era of [1,2,3] as const) {
      const healthy = buildingArt(era,faction,type)
      const broken = buildingArt(era,faction,type,true)
      check(healthy.key !== broken.key && (era === 3 ? broken.key === 'danos' :
        healthy.key === 'era-'+era && healthy.index === broken.index),'Arte por era e dano')
    }
  }
}
const longGame = new Match('elves','orcs')
// Mantém a partida aberta para observar a economia da IA depois de duas ondas.
for (let i=0;i<400/rules.step && longGame.players[1].era<3;i++) {
  longGame.step()
  const home = longGame.home(0)!
  home.hp = home.maxHp
  check(longGame.players[1].gold >= 0,'IA só usa o ouro que possui')
}
check(longGame.players[1].era === 3 && longGame.ai!.waves >= 2,'IA alcança a última era em uma partida longa')
console.log('Três eras, preços, IA, obras, fila, saúde, soldados e arte OK')
