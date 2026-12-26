import type * as Phaser from 'phaser'
import type { Era } from '../config/eras'
import { factionIds, type Faction, type Structure } from '../config/factions'

type Classic = Exclude<Structure,'tower'>
const rows: Record<Classic,number> = { main: 0, house: 1, military: 2, archery: 3 }
const finalSheets: Record<Classic,string> = { main: 'castelos', house: 'casas', military: 'vilas', archery: 'vilas' }

export function buildingArt(era: Era, faction: Faction, type: Structure, damaged = false) {
  const column = factionIds.indexOf(faction)
  // Torres: uma fileira por era. A arte destruída ainda não existe; usa a inteira.
  if (type === 'tower') return { key: 'torres', index: (era - 1) * 3 + column }
  if (era === 3 && !damaged) {
    return { key: finalSheets[type], index: column + (type === 'archery' ? 3 : 0) }
  }
  const key = era === 3 ? 'danos' : 'era-' + era + (damaged ? '-danos' : '')
  return { key, index: rows[type] * 3 + column }
}

export function loadStructures(scene: Phaser.Scene) {
  for (const key of ['era-1','era-2','era-1-danos','era-2-danos']) {
    scene.load.spritesheet(key,'/art/'+key+'.png',{ frameWidth: 384, frameHeight: 384 })
  }
  scene.load.image('danos-source','/art/danos.png')
  scene.load.spritesheet('torres','/art/torres.png',{ frameWidth: 384, frameHeight: 384 })
}

// Só a folha de danos da Era III tem fileiras de alturas irregulares.
export function prepareStructures(scene: Phaser.Scene) {
  const key = 'danos'
  const cuts = [0,362,716,1076,1448]
  const source = scene.textures.get(key+'-source').getSourceImage() as HTMLImageElement
  const cell = source.width/3
  const atlas = scene.textures.createCanvas(key,source.width,cell*4)!
  const ctx = atlas.context
  for (let row=0;row<4;row++) {
    ctx.drawImage(source,0,cuts[row],source.width,cuts[row+1]-cuts[row],0,row*cell,source.width,cell)
    for (let col=0;col<3;col++) atlas.add(row*3+col,0,col*cell,row*cell,cell,cell)
  }
  const pixels = ctx.getImageData(0,0,source.width,cell*4)
  for (let i=3;i<pixels.data.length;i+=4) pixels.data[i] = (pixels.data[i]-40)*255/215
  ctx.putImageData(pixels,0,0)
  scene.textures.remove(key+'-source')
}
