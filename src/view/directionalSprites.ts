import type { Role } from '../config/factions'
import type { UnitArt } from './unitArt'
import type { Point, Unit } from '../game/types'

// Uma volta em oitavos, a partir da frente, passando pelo perfil direito.
export const viewCount = 8
export type DirectionalLook = Point & { view: number }

export function directionalLook(u: Unit, previous?: DirectionalLook, target?: Point): DirectionalLook {
  const {x,y} = u
  const last = previous?.view ?? {down:0,right:2,up:4,left:6}[u.facing]
  const dx = target ? target.x-x : u.moving && previous ? x-previous.x : 0
  const dy = target ? target.y-y : u.moving && previous ? y-previous.y : 0
  if (Math.hypot(dx,dy) < .01) return {x,y,view:last}
  const angle = 4*Math.atan2(dx,dy)/Math.PI
  // A margem evita alternar entre dois quadros em trajetos quase diagonais.
  const delta = (angle-last+20)%8-4
  return {x,y,view:Math.abs(delta)<.56 ? last : (Math.round(angle)+8)%8}
}

export function pickOffset(view: number) {
  const col = Math.min(view,8-view)
  return {x:[0,8,10,8,0][col]*(view>4 ? -1 : 1), y:[4,3,3,2,1][col]}
}

// Medidas em pixels das folhas. As linhas de ação vão da preparação ao retorno.
const humanActions = {
  worker: {feet:[248,503,742,978,1235], centers:[138,385,622,872,1125], scale:.352},
  melee: {feet:[244,503,751,992,1237], centers:[139,389,622,863,1114], scale:.352},
  ranged: {feet:[243,494,745,998,1247], centers:[138,386,621,866,1120], scale:.352}
}

const elfActions = {
  worker: {feet:[246,532,767,985,1242],centers:[142,381,610,858,1111],scale:.366},
  melee: {feet:[239,498,736,982,1229],centers:[132,382,619,863,1116],scale:.374},
  ranged: {feet:[243,488,737,982,1236],centers:[134,381,616,867,1120],scale:.37}
}

const orcActions = {
  worker: {feet:[239,512,743,967,1228],centers:[125,375,605,856,1124],scale:.34},
  melee: {feet:[241,509,758,987,1229],centers:[140,391,620,862,1118],scale:.355},
  ranged: {feet:[242,491,741,991,1245],centers:[130,378,610,853,1123],scale:.344}
}

const actions = {
  orcs1: {
    worker: {feet:[248,522,754,982,1239],centers:[125,371,607,854,1114],scale:.327},
    melee: {feet:[247,503,749,986,1234],centers:[141,383,608,843,1103],scale:.332},
    ranged: {feet:[246,499,743,992,1245],centers:[130,368,605,850,1103],scale:.333}
  },
  orcs2: {
    worker: {feet:[244,522,763,989,1231],centers:[124,364,600,854,1113],scale:.348},
    melee: {feet:[246,499,749,985,1235],centers:[137,382,616,858,1113],scale:.343},
    ranged: {feet:[247,493,742,991,1239],centers:[136,382,609,851,1106],scale:.341}
  },
  humans1: {
    worker: {feet:[259,530,770,986,1242],centers:[134,377,607,874,1120],scale:.347},
    melee: {feet:[266,532,783,1013,1245],centers:[129,377,619,875,1127],scale:.34},
    ranged: {feet:[255,511,769,1018,1245],centers:[146,382,612,857,1102],scale:.355}
  },
  humans2: {
    worker: {feet:[204,423,617,804,1020],centers:[165,454,747,1074,1373],scale:.435},
    melee: {feet:[254,523,767,998,1241],centers:[128,375,617,869,1126],scale:.35},
    ranged: {feet:[245,490,738,985,1239],centers:[121,361,599,852,1114],scale:.369}
  },
  humans:humanActions, elves:elfActions, orcs:orcActions
}
const advance = {
  orcs1:[138,372,592,845,1102],
  orcs2:[136,368,597,839,1108],
  humans1:[122,366,605,874,1113],
  humans2:[128,354,604,857,1114],
  humans:[129,373,610,850,1102],
  elves:[124,353,606,860,1116],
  orcs:[132,373,598,850,1109]
}

function actionEdges(art: UnitArt, role: Role) {
  if (art==='humans1') return [0,260,503,758,978,1261]
  if (art==='humans2') {
    if (role==='worker') return [0,316,620,919,1210,1536]
    if (role==='melee') return [0,255,495,770,1004,1261]
    return [0,253,512,732,975,1247]
  }
  if (art==='orcs1' || art==='orcs2') return [0,260,515,757,1002,1254]
  if (art==='orcs') return [0,260,518,755,1006,1254]
  return role==='melee' ? [0,260,527,770,1011,1254] : [0,260,521,755,992,1254]
}

export function drawDirectionalAction(ctx: CanvasRenderingContext2D, image: HTMLImageElement | HTMLCanvasElement,
  faction: UnitArt, role: Role, view: number, frame: number, cell: number) {
  const col = Math.min(view,8-view)
  const {feet,centers,scale} = actions[faction][role]
  const edges = actionEdges(faction,role)
  const left = edges[col], top = frame ? feet[frame-1] : 0
  const width = edges[col+1]-left, height = feet[frame]-top
  // Na diagonal de costas, a lâmina da Vila já aponta para a direita durante a estocada.
  const thrust = faction==='humans2' && role==='melee' && (frame===2 || frame===3)
  const reversed = col===3 && !thrust &&
    (faction==='humans1' || faction==='humans2' || (faction==='humans' && role==='ranged'))
  const flip = (view>4) !== reversed
  // A passada se alonga no impacto e na recuperação do golpe.
  const center = role==='melee' && frame>=3 ? advance[faction][col] : centers[col]
  ctx.translate(cell/2,cell*.94)
  ctx.scale(flip ? -scale : scale,scale)
  ctx.drawImage(image,left,top,width,height,left-center,-height,width,height)
}

// Referências da cintura, barra da túnica e botas na folha de repouso.
const humanPoses = {
  ranged: {top:0,feet:325,hem:244,centers:[179,489,770,1061,1361],scale:.286},
  melee: {top:353,feet:640,hem:554,centers:[180,493,767,1064,1360],scale:.3},
  worker: {top:675,feet:983,hem:883,centers:[177,485,764,1050,1362],scale:.286}
}

const elfPoses = {
  ranged: {top:0,feet:322,hem:265,centers:[170,490,754,1056,1370],scale:.286},
  melee: {top:347,feet:644,hem:580,centers:[177,489,750,1057,1372],scale:.295},
  worker: {top:670,feet:985,hem:888,centers:[168,478,752,1056,1366],scale:.28}
}

const orcPoses = {
  ranged: {top:0,feet:316,hem:268,centers:[178,490,765,1061,1366],scale:.262},
  melee: {top:342,feet:640,hem:575,centers:[180,496,758,1054,1360],scale:.28},
  worker: {top:677,feet:973,hem:897,centers:[176,478,746,1053,1364],scale:.276}
}
const poses = {
  orcs1: {
    ranged: {top:0,feet:320,hem:269,centers:[177,490,762,1051,1364],scale:.256},
    melee: {top:345,feet:644,hem:580,centers:[178,490,758,1052,1363],scale:.273},
    worker: {top:674,feet:986,hem:916,centers:[175,476,747,1053,1366],scale:.263}
  },
  orcs2: {
    ranged: {...orcPoses.ranged,feet:320,scale:.257},
    melee: {...orcPoses.melee,feet:642,scale:.278},
    worker: {...orcPoses.worker,feet:974,scale:.282}
  },
  humans1: {
    ranged: {top:0,feet:322,hem:234,centers:[172,483,762,1068,1366],scale:.286},
    // Túnica de machadeiro: a barra fica acima da antiga bermuda.
    melee: {top:350,feet:663,hem:556,centers:[172,483,762,1068,1366],scale:.286},
    worker: {top:685,feet:1006,hem:911,centers:[172,483,762,1068,1366],scale:.28}
  },
  humans2: {
    ranged: {top:0,feet:318,hem:238,centers:[166,472,764,1064,1368],scale:.284},
    melee: {top:345,feet:658,hem:557,centers:[166,472,760,1064,1368],scale:.286},
    worker: {top:685,feet:1010,hem:901,centers:[166,472,760,1060,1368],scale:.275}
  },
  humans:humanPoses, elves:elfPoses, orcs:orcPoses
}

// Recortes de uma bota de frente, de perfil e de costas. As botas de perfil
// vêm da vista diagonal para que os dois pés se separem durante a passada.
type Boot = [x:number,y:number,width:number,height:number]
const humanBoots: Record<Role,Boot[]> = {
  ranged: [[122,249,50,72],[487,248,52,65],[1362,240,57,83]],
  melee: [[126,557,48,79],[496,554,48,72],[1366,554,47,80]],
  worker: [[123,888,50,90],[484,901,56,64],[1365,893,53,86]]
}

const elfBoots: Record<Role,Boot[]> = {
  ranged: [[110,263,48,59],[497,264,55,54],[1382,260,47,61]],
  melee: [[121,574,43,65],[492,579,52,55],[1381,573,43,65]],
  worker: [[105,894,53,89],[480,897,58,75],[1373,894,53,87]]
}

const orcBoots: Record<Role,Boot[]> = {
  ranged: [[107,254,58,59],[490,268,67,43],[1375,250,62,64]],
  melee: [[109,571,61,67],[493,573,70,60],[1370,573,60,64]],
  worker: [[103,896,62,73],[480,893,64,70],[1371,894,65,78]]
}
const boots: Record<UnitArt,Record<Role,Boot[]>> = {
  orcs1: {
    ranged: [[105,247,62,70],[489,270,66,43],[1373,247,63,71]],
    melee: [[106,579,64,65],[493,578,65,61],[1370,578,64,66]],
    worker: [[101,913,61,70],[478,916,69,62],[1372,914,68,71]]
  },
  orcs2: orcBoots,
  humans1: {
    ranged: [[117,230,51,90],[486,230,55,83],[1370,230,50,90]],
    melee: [[117,570,51,90],[486,570,55,83],[1370,570,50,90]],
    worker: [[117,910,51,93],[486,910,55,84],[1370,910,50,93]]
  },
  humans2: {
    ranged: [[104,235,55,80],[471,235,60,72],[1372,235,58,80]],
    melee: [[104,555,58,100],[474,555,56,93],[1372,555,56,100]],
    worker: [[99,900,63,106],[473,900,59,99],[1372,900,62,106]]
  },
  humans:humanBoots, elves:elfBoots, orcs:orcBoots
}

export function drawDirectionalPose(ctx: CanvasRenderingContext2D, sheet: HTMLCanvasElement,
  faction: UnitArt, role: Role, view: number, cell: number, phase?: number, breath=0) {
  const col = Math.min(view,8-view)
  const orc = faction.startsWith('orcs')
  const {top,feet,hem,centers,scale} = poses[faction][role]
  const center = centers[col], height = feet-top
  const left = [0,340,650,915,1200][col], width = [340,310,265,285,336][col]
  const early = faction==='humans1' || faction==='humans2'
  const reversed = col===3 && (early || (faction==='humans' && role!=='worker'))
  const flip = (view>4) !== reversed
  ctx.translate(cell/2,cell*.94)
  ctx.scale(flip ? -scale : scale,scale)
  const draw = () => ctx.drawImage(sheet,left,top,width,height,left-center,-height,width,height)
  if (phase===undefined && !breath) return draw()

  // A máscara preserva a espada e a ponta da picareta ao lado das pernas.
  const legs = new Path2D()
  const split = hem-feet
  if (faction==='humans2' && role==='melee' && col===1) {
    legs.rect(-57,split,117,-split)
    legs.addPath(new Path2D('M -50 -101 L -38 -101 L -15 -10 L -24 -27 Z'))
  } else if (early && role==='melee' && col===2) {
    const edge = faction==='humans1' ? 27 : 10
    legs.moveTo(-46,split)
    legs.lineTo(edge,split)
    legs.lineTo(43,0)
    legs.lineTo(-46,0)
    legs.closePath()
  } else if (early) {
    const half = (faction==='humans1' ? [56,59,42,56,57] : [68,68,45,62,67])[col]
    legs.rect(-half,split,2*half,-split)
  } else if (faction==='orcs1' && role==='melee' && col===1) {
    legs.addPath(new Path2D('M -42 -64 L 72 -64 L 72 0 L -74 0 L -74 -20 L -45 -24 L -38 -31 Z'))
  } else if (orc && role==='melee' && col===1) {
    // O tacape passa à frente da bota na diagonal e no perfil.
    legs.addPath(new Path2D('M -36 -65 L 73 -65 L 73 0 L -74 0 L -74 -14 L -50 -17 L -44 -29 Z'))
  } else if (orc && role==='melee' && col===2) {
    legs.addPath(new Path2D('M -53 -65 L 28 -65 L 59 -42 L 59 0 L -53 0 Z'))
  } else if (orc) {
    const half = [75,75,52,59,75][col]
    legs.rect(-half,split,2*half,-split)
  } else if (faction==='elves') {
    // Os recortes terminam antes da espada, do escudo e do cabo da picareta.
    const half = [65,62,48,57,62][col]
    legs.rect(-half,split,2*half,-split)
  } else if (role==='melee' && col===1) {
    legs.moveTo(-34,split)
    legs.lineTo(53,split)
    legs.lineTo(53,0)
    legs.lineTo(-16,0)
    legs.closePath()
  } else if (role==='melee' && col===2) {
    legs.moveTo(-36,split)
    legs.lineTo(20,split)
    legs.lineTo(50,0)
    legs.lineTo(-36,0)
    legs.closePath()
  } else {
    const half = col===2 ? 45 : col===3 ? 51 : 57
    legs.rect(-half,split,2*half,-split)
  }
  let lift = breath*6, lean = breath*.009
  if (phase===undefined) {
    ctx.save()
    ctx.scale(1,1+(lift+2)/(-split))
    ctx.clip(legs)
    draw()
    ctx.restore()
  } else {
    const side = col===2, vertical = col===0 || col===4
    const [bx,by,bw,bh] = boots[faction][role][vertical ? (col===0 ? 0 : 2) : 1]
    const forward = reversed ? -1 : 1
    lift = 7*Math.sin(phase)**2
    lean = .022*Math.sin(phase)
    for (const sign of [-1,1]) {
      const travel = sign*Math.cos(phase)
      const footLift = 23*Math.max(0,-sign*Math.sin(phase))
      const hip = sign*(side ? 0 : vertical ? (orc ? 36 : 25) : (orc ? 23 : 16))
      const x = hip + (vertical ? sign*4 : forward*(side ? 42 : 28)*travel)
      const y = -6-footLift+(col<2 ? 1 : col===2 ? 0 : -1)*travel*7
      const dy = y-split+lift+6
      const angle = Math.atan2(hip-x,dy)
      const length = Math.hypot(hip-x,dy)
      ctx.save()
      if (sign<0 && !vertical) ctx.globalAlpha=.92
      ctx.translate(x,y)
      ctx.rotate(angle)
      if (vertical ? (col===0 ? sign>0 : sign<0) : forward<0) ctx.scale(-1,1)
      // A sola fica no ponto de apoio enquanto a perna acompanha o quadril.
      ctx.drawImage(sheet,bx,by,bw,bh,-bw/2,-length,bw,length)
      ctx.restore()
    }
  }
  ctx.translate(0,-lift)
  ctx.rotate(lean)
  legs.rect(-cell/scale,-cell/scale,2*cell/scale,2*cell/scale)
  ctx.clip(legs,'evenodd')
  draw()
}
