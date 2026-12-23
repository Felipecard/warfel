import type * as Phaser from 'phaser'
import { factionIds, type Faction, type Role } from '../config/factions'
import { miningContact, miningPhase } from '../game/economy'
import type { Facing, Unit } from '../game/types'

const directions: Facing[] = ['down','up','left','right']
const roles: Role[] = ['worker','melee','ranged']
const steps = 12
const cell = 112
const actionColumn = steps + 1
const breathSteps = 12
const columns = actionColumn + 1 + breathSteps
const stride = 48

// Centro do corpo, base dos pés e altura livre para articular as pernas.
// Cada linha usa as quatro poses da captura na ordem original.
type Pose = [center: number, feet: number, leg: number]
const anchors: Record<Faction, Pose[]> = {
  humans: [
    [86,248,74],[278,246,70],[469,246,65],[660,246,65],
    [87,496,54],[278,494,54],[472,493,51],[659,494,60],
    [87,745,73],[278,744,70],[473,745,70],[658,745,70]
  ],
  orcs: [
    [191,357,57],[545,357,55],[912,360,62],[1247,358,62],
    [189,710,57],[544,710,57],[917,712,60],[1242,713,60],
    [184,1071,54],[544,1070,54],[912,1073,64],[1237,1073,64]
  ],
  elves: [
    [100,254,69],[283,252,69],[470,250,59],[647,250,59],
    [100,496,45],[283,492,44],[476,490,38],[647,490,36],
    [100,736,50],[283,732,39],[469,731,37],[647,731,37]
  ]
}

// Os pontos de apoio seguem a ordem do atlas de movimento, mesmo quando
// as poses de ação estão em outra ordem na imagem de origem.
type Anchor = [center: number, feet: number]
const actionAnchors: Record<Faction, Anchor[]> = {
  humans: [
    [92,711],[273,709],[467,710],[625,710],
    [92,233],[274,231],[462,231],[631,232],
    [90,473],[273,471],[464,472],[638,472]
  ],
  orcs: [
    [170,366],[521,366],[911,366],[1226,366],
    [176,681],[493,682],[897,673],[1234,679],
    [157,1069],[530,1069],[916,1071],[1226,1071]
  ],
  elves: [
    [104,702],[277,701],[460,699],[628,698],
    [106,239],[293,238],[460,237],[631,238],
    [98,472],[285,469],[459,469],[634,473]
  ]
}

export const actors = (faction: Faction) => 'actors-' + faction
export const portrait = (role: Role) => roles.indexOf(role)*directions.length*columns

function actionDirection(u: Unit) {
  if (u.moving) return
  const phase = miningPhase(u)
  if (phase !== undefined) {
    // De frente e de costas a picareta está levantada. De lado a pose
    // mostra o contato com a rocha.
    const raised = u.facing === 'up' || u.facing === 'down'
    if (raised ? phase < miningContact : phase >= miningContact) return u.facing
  }
  // O alvo pode morrer ou mudar antes do fim da pose do último golpe.
  const duration = u.role === 'melee' ? .23 : .3
  if (u.strikeFacing && u.stats.interval - u.cooldown < duration) return u.strikeFacing
}

// Inspiração um pouco mais curta que a expiração. Cada unidade mantém
// seu próprio ritmo, inclusive ao pausar e retomar a partida.
function breathStep(id: number, time: number) {
  const period = 3.1 + (id * .38197 % 1) * .9
  const phase = (time / period + id * .70711) % 1
  const t = phase < .42 ? phase / .42 : (1 - phase) / .58
  return Math.round(breathSteps * (.5 - .5 * Math.cos(Math.PI*t)))
}

export function unitFrame(u: Unit, time?: number) {
  const action = actionDirection(u)
  const row = portrait(u.role) + directions.indexOf(action ?? u.facing)*columns
  if (action) return row + actionColumn
  if (time !== undefined && u.order.type === 'idle' && !u.moving && !u.strikeFacing) {
    const step = breathStep(u.id,time)
    return step ? row + actionColumn + step : row
  }
  if (!u.moving) return row
  return row + 1 + Math.floor(u.walkDistance * steps / stride) % steps
}

// Chave de cor usada somente na carga. Os PNGs originais permanecem intactos.
function sourceSheet(image: HTMLImageElement, background?: number) {
  const sheet = document.createElement('canvas')
  sheet.width = image.width
  sheet.height = image.height
  const ctx = sheet.getContext('2d')!
  ctx.drawImage(image,0,0)
  const pixels = ctx.getImageData(0,0,sheet.width,sheet.height)
  const data = pixels.data
  for (let i=0;i<data.length;i+=4) {
    if (background === undefined) {
      // As folhas com transparência têm uma névoa residual entre as poses.
      data[i+3] = (data[i+3]-52)*1.35
      continue
    }
    const r = data[i], g = data[i+1], b = data[i+2]
    const delta = Math.max(Math.abs(r-background),Math.abs(g-background),Math.abs(b-background))
    // As trilhas de espada e a fumaça da besta foram compostas sobre
    // fundo escuro. Recupera a transparência dos cinzas nesses efeitos.
    if (background !== 31 && Math.max(r,g,b)-Math.min(r,g,b) <= 5 && r < 100) {
      data[i+3] *= Math.max(0,r-background-5) / (190-background)
      data[i] = data[i+1] = data[i+2] = 190
      continue
    }
    if (delta < 17) data[i+3] *= (delta-6)/11
  }
  ctx.putImageData(pixels,0,0)
  return sheet
}

function drawAction(ctx: CanvasRenderingContext2D, sheet: HTMLCanvasElement, faction: Faction, row: number) {
  const [center,feet] = actionAnchors[faction][row]
  const role = roles[Math.floor(row/4)]
  const col = row%4
  if (faction === 'orcs') {
    const edges = [0,340,680,1074,1448]
    const top = { worker: 0, melee: 380, ranged: 695 }[role]
    const left = edges[col], width = edges[col+1]-left
    const scale = cell / { worker: col < 2 ? 395 : 432, melee: 430, ranged: 478 }[role]
    ctx.translate(cell/2,cell*.94)
    ctx.scale(scale,scale)
    ctx.drawImage(sheet,left,top,width,feet-top,left-center,top-feet,width,feet-top)
    return
  }
  const top = { melee: 25, ranged: 251, worker: 477 }[role]
  const edges = [2,186,366,550,733]
  const left = edges[col], right = edges[col+1]
  ctx.translate(cell/2,cell*.94)
  const scale = cell / (role === 'melee' ? 235 : 241)
  const longSword = faction === 'elves' && role === 'melee' && col === 1
  ctx.scale(longSword ? cell/256 : scale,scale)
  ctx.translate(-center,-feet)

  // As duas espadas centrais passam entre as poses vizinhas.
  if (role === 'melee' && (col === 1 || col === 2)) {
    const edge = col === 1 ? left : right
    ctx.beginPath()
    ctx.moveTo(edge,top)
    if (faction === 'elves') {
      ctx.lineTo(340,top)
      ctx.lineTo(340,118)
      ctx.lineTo(423,150)
      ctx.lineTo(423,175)
      ctx.lineTo(356,180)
    } else {
      ctx.lineTo(360,top)
      ctx.lineTo(360,98)
      ctx.lineTo(343,116)
    }
    ctx.lineTo(343,feet)
    ctx.lineTo(edge,feet)
    ctx.closePath()
    ctx.clip()
    ctx.drawImage(sheet,edges[1],top,edges[3]-edges[1],feet-top,edges[1],top,edges[3]-edges[1],feet-top)
    return
  }
  ctx.drawImage(sheet,left,top,right-left,feet-top,left,top,right-left,feet-top)
}

function drawPose(ctx: CanvasRenderingContext2D, sheet: HTMLCanvasElement,
                  pose: Pose, row: number, frame: number, orc: boolean) {
  const [center, feet, leg] = pose
  const col = row%4, role = Math.floor(row/4)
  const span = orc ? 362 : 188
  const x = col*span, top = (orc ? [0,364,722] : [10,270,515])[role]
  const height = feet-top
  // Silhueta mais baixa e passada mais larga, sem achatar a arte.
  const scale = cell / (orc ? [446,460,478][role] : 246)
  const stepScale = orc ? 1.6 : 1
  const phase = (frame-1)*Math.PI*2/steps
  const lift = Math.sin(phase)**2*5*stepScale
  ctx.save()
  ctx.translate(cell/2,cell*.94)
  ctx.scale(scale,scale)

  if (frame > actionColumn) {
    // Mantém as botas e as pernas na pose original. A barra da roupa
    // sobrepõe o início das pernas durante toda a elevação do tronco.
    const breath = (frame-actionColumn)/breathSteps
    const rise = (orc ? 2.4 : 2.65)/scale
    // Espadas baixas ficam fora da área fixa. A passada lateral dos
    // orcs ocupa quase toda a largura da pose, inclusive as pontas das botas.
    const sword = !orc && role === 1
    const half = (col < 2 ? 17 : 29)/scale
    ctx.save()
    ctx.beginPath()
    if (sword) ctx.rect(-half,-leg,half*2,leg)
    else ctx.rect(x-center,-leg,span,leg)
    ctx.clip()
    ctx.drawImage(sheet,x,top,span,height,x-center,-height,span,height)
    ctx.restore()

    // Ao inspirar, os ombros recuam levemente em torno do quadril.
    // Armas, mãos e cabeça acompanham o tronco sem mudar de tamanho.
    const lean = [ .004, -.004, .013, -.013 ][col]
    ctx.translate(0,-leg-rise*breath)
    ctx.rotate(lean*breath)
    ctx.translate(0,leg)
    ctx.beginPath()
    ctx.rect(x-center,-height,span,height-leg+rise+1/scale)
    if (sword) {
      ctx.rect(x-center,-leg,center-x-half,leg)
      ctx.rect(half,-leg,x+span-center-half,leg)
    }
    ctx.clip()
    ctx.drawImage(sheet,x,top,span,height,x-center,-height,span,height)
  } else if (!frame) {
    ctx.drawImage(sheet,x,top,span,height,x-center,-height,span,height)
  } else {
    // As pernas giram de forma independente sob a túnica. O pé de apoio
    // fica no chão enquanto o outro passa por ele. Armas e escudos não invertem.
    const side = col >= 2
    const width = orc ? (side ? 140 : 104) : (side ? 63 : 33)
    const swing = Math.sin(phase)
    for (const sign of [-1,1]) {
      const pivot = sign*(orc ? 55 : side ? 16 : 13)
      // De perfil os pés se aproximam na passagem, trocando o apoio
      // sem cruzar os joelhos. De frente e costas, alterna a elevação.
      const angle = sign*(side ? (orc ? .38 : .51)*swing*swing : .06*swing)
      const forward = (col === 2 ? -1 : 1)*sign
      const rise = side ? (8 + 7*forward*Math.sin(2*phase))*swing*swing
                        : 17*Math.max(0,sign*swing)
      const left = sign < 0 ? -width : 0
      ctx.save()
      ctx.translate(pivot - (side ? sign*5*stepScale*swing*swing : 0),-leg-rise*stepScale)
      ctx.rotate(angle)
      ctx.drawImage(sheet,center+left,feet-leg-5,width,leg+5,left-pivot,-5,width,leg+5)
      ctx.restore()
    }
    const h = height-leg+4
    ctx.beginPath()
    ctx.rect(x-center,-height-lift,span,h)
    ctx.rect(x-center,-height-lift,center-x-width,height)
    ctx.rect(width,-height-lift,x+span-center-width,height)
    ctx.clip()
    ctx.drawImage(sheet,x,top,span,height,x-center,-height-lift,span,height)
  }
  ctx.restore()
}

export function prepareActors(scene: Phaser.Scene) {
  for (const faction of factionIds) {
    const key = actors(faction)
    const orc = faction === 'orcs'
    const sheet = sourceSheet(scene.textures.get(faction).getSourceImage() as HTMLImageElement,orc ? undefined : 31)
    if (!orc) sheet.getContext('2d')!.clearRect(330,714,88,41)
    const actionKey = 'action-' + faction
    const action = sourceSheet(scene.textures.get(actionKey).getSourceImage() as HTMLImageElement,orc ? undefined : 24)
    const atlas = scene.textures.createCanvas(key,columns*cell,anchors[faction].length*cell)!
    const ctx = atlas.context
    ctx.imageSmoothingQuality = 'high'
    anchors[faction].forEach((pose,row) => {
      for (let frame=0;frame<columns;frame++) {
        const x = frame*cell, y = row*cell
        atlas.add(row*columns+frame,0,x,y,cell,cell)
        ctx.save()
        ctx.translate(x,y)
        ctx.beginPath()
        ctx.rect(0,0,cell,cell)
        ctx.clip()
        if (frame === actionColumn) drawAction(ctx,action,faction,row)
        else drawPose(ctx,sheet,pose,row,frame,orc)
        ctx.restore()
      }
    })
    scene.textures.remove(faction)
    scene.textures.remove(actionKey)
  }
}
