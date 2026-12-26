import { drawDirectionalPose, drawDirectionalAction, directionalLook, viewCount } from './directionalSprites'
import type * as Phaser from 'phaser'
import type { Role } from '../config/factions'
import type { UnitArt } from './unitArt'
import { miningContact, miningPhase } from '../game/economy'
import type { Unit } from '../game/types'

const roles: Role[] = ['worker','melee','ranged']
const steps = 24
const strikeSteps = 5

// O quarto quadro de cada folha mostra o contato ou a soltura da flecha.
function strikeFrame(u: Unit, untilReach?: number) {
  if (u.role === 'worker') {
    const phase = miningPhase(u)
    // Sem minerar ou construir, o golpe de ataque segue o mesmo ritmo dos soldados.
    if (phase === undefined) return attackFrame(u,untilReach)
    if (phase < .14) return 0
    if (phase < .36) return 1
    if (phase < miningContact) return 2
    if (phase < .74) return 3
    return 4
  }
  return attackFrame(u,untilReach)
}

function attackFrame(u: Unit, untilReach?: number) {
  const archer = u.role === 'ranged'
  if (u.strikeFacing && !u.moving) {
    const elapsed = u.stats.interval-u.cooldown
    if (elapsed < (archer ? .14 : .10)) return 3
    if (elapsed < (archer ? .33 : .23)) return 4
  }
  if (untilReach === undefined || (u.order.type !== 'attack' && u.order.type !== 'raid')) return
  const remaining = Math.max(untilReach,u.cooldown)
  if (remaining <= (archer ? .19 : .07)) return 2
  if (remaining <= (archer ? .30 : .21)) return 1
  if (remaining <= (archer ? .40 : .30)) return 0
}

const cell = 112
const actionColumn = steps + 1
const breathSteps = 12
const columns = actionColumn + strikeSteps + breathSteps
const stride = 48

export const actors = (faction: UnitArt) => 'actors-' + faction
export const portrait = (role: Role) => roles.indexOf(role)*viewCount*columns

// Inspiração um pouco mais curta que a expiração. Cada unidade mantém
// seu próprio ritmo, inclusive ao pausar e retomar a partida.
function breathStep(id: number, time: number) {
  const period = 3.1 + (id * .38197 % 1) * .9
  const phase = (time / period + id * .70711) % 1
  const t = phase < .42 ? phase / .42 : (1 - phase) / .58
  return Math.round(breathSteps * (.5 - .5 * Math.cos(Math.PI*t)))
}

export function unitFrame(u: Unit, time?: number, view = directionalLook(u).view,
  untilReach?: number, distance = u.walkDistance) {
  const row = portrait(u.role)+view*columns
  const strike = strikeFrame(u,untilReach)
  if (strike !== undefined) return row + actionColumn + strike
  if (time !== undefined && u.order.type === 'idle' && !u.moving && !u.strikeFacing) {
    const step = breathStep(u.id,time)
    return step ? row + steps + strikeSteps + step : row
  }
  if (!u.moving) return row
  return row + 1 + Math.floor(distance * steps / stride) % steps
}

// Remove a névoa de baixa opacidade entre as poses somente na carga.
function sourceSheet(image: HTMLImageElement, threshold=52, gain=1.35) {
  const sheet = document.createElement('canvas')
  sheet.width = image.width
  sheet.height = image.height
  const ctx = sheet.getContext('2d')!
  ctx.drawImage(image,0,0)
  const pixels = ctx.getImageData(0,0,sheet.width,sheet.height)
  const data = pixels.data
  for (let i=3;i<data.length;i+=4) data[i] = (data[i]-threshold)*gain
  ctx.putImageData(pixels,0,0)
  return sheet
}

export function prepareActors(scene: Phaser.Scene, art: ReadonlySet<UnitArt>) {
  for (const faction of art) {
    const source = scene.textures.get(faction).getSourceImage() as HTMLImageElement
    const sheet = faction==='orcs2' ? sourceSheet(source,232,16) : sourceSheet(source)
    // Quebra as linhas do atlas para manter os lados abaixo de 4096 px.
    const wrap = 32
    const atlas = scene.textures.createCanvas(actors(faction),wrap*cell,Math.ceil(columns*roles.length*viewCount/wrap)*cell)!
    const ctx = atlas.context
    ctx.imageSmoothingQuality = 'high'
    for (const kind of roles) {
      const key = faction+'-'+kind
      const image = scene.textures.get(key).getSourceImage() as HTMLImageElement
      // Compensa a opacidade residual do fundo de cada folha antes de recortar.
      let attack: HTMLImageElement | HTMLCanvasElement = image
      if (key==='humans2-worker') attack = sourceSheet(image,223,14)
      if (faction==='orcs1' || faction==='orcs2') attack = sourceSheet(image,65,1.45)
      for (let view=0;view<viewCount;view++) {
        const first = portrait(kind)+view*columns
        for (let frame=0;frame<columns;frame++) {
          const strike = frame-actionColumn
          const acting = strike>=0 && strike<strikeSteps
          const index = first+frame
          const x = index%wrap*cell, y = Math.floor(index/wrap)*cell
          atlas.add(index,0,x,y,cell,cell)
          ctx.save()
          ctx.translate(x,y)
          ctx.beginPath()
          ctx.rect(0,0,cell,cell)
          ctx.clip()
          if (acting) {
            drawDirectionalAction(ctx,attack,faction,kind,view,strike,cell)
          } else {
            const phase = frame>0 && frame<=steps ? (frame-1)*2*Math.PI/steps : undefined
            const breath = Math.max(0,frame-steps-strikeSteps)/breathSteps
            drawDirectionalPose(ctx,sheet,faction,kind,view,cell,phase,breath)
          }
          ctx.restore()
        }
      }
      scene.textures.remove(key)
    }
    scene.textures.remove(faction)
  }
}
