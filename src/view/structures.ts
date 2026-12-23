import type * as Phaser from 'phaser'
import type { Era } from '../config/eras'
import { factionIds, type Faction, type Structure } from '../config/factions'

const rows: Record<Structure,number> = { main: 0, house: 1, military: 2, archery: 3 }
const finalSheets: Record<Structure,string> = { main: 'castelos', house: 'casas', military: 'vilas', archery: 'vilas' }

export function buildingArt(era: Era, faction: Faction, type: Structure, damaged = false) {
  const column = factionIds.indexOf(faction)
  if (era === 3 && !damaged) {
    return { key: finalSheets[type], index: column + (type === 'archery' ? 3 : 0) }
  }
  const key = era === 3 ? 'danos' : 'era-' + era + (damaged ? '-danos' : '')
  return { key, index: rows[type] * 3 + column }
}

// Limites verticais entre as fileiras de cada folha de arte.
const sheets = {
  'era-1': [0,375,707,1084,1448],
  'era-2': [0,365,714,1072,1448],
  'era-1-danos': [0,375,707,1084,1448],
  'era-2-danos': [0,365,714,1072,1448],
  danos: [0,362,716,1076,1448]
}

export function loadStructures(scene: Phaser.Scene) {
  for (const key of Object.keys(sheets)) scene.load.image(key+'-source','/art/'+key+'.png')
}

export function prepareStructures(scene: Phaser.Scene) {
  for (const [key,cuts] of Object.entries(sheets)) {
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
}
