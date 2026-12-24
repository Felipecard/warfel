import type { Era } from '../config/eras'
import type { Faction } from '../config/factions'

export const unitSheets = {
  humans1: 'humanos-1',
  humans2: 'humanos-2',
  humans: 'humanos',
  orcs1: 'orcs-1',
  orcs2: 'orcs-2',
  orcs: 'orcs-oito',
  elves: 'elfos'
}
export type UnitArt = keyof typeof unitSheets

const byEra: Record<Faction,Record<Era,UnitArt>> = {
  humans: {1:'humans1', 2:'humans2', 3:'humans'},
  orcs: {1:'orcs1', 2:'orcs2', 3:'orcs'},
  elves: {1:'elves', 2:'elves', 3:'elves'}
}

// Humanos e orcs usam a escala do arqueiro, independentemente da colisão.
export function visualRadius(faction: Faction, radius: number) {
  return faction === 'elves' ? radius : 13
}

export function unitArt(faction: Faction, era: Era): UnitArt {
  return byEra[faction][era]
}

// Só monta os atlas das facções em campo, inclusive em duelos da mesma facção.
export function matchArt(factions: Faction[]) {
  const art = new Set<UnitArt>()
  for (const faction of factions) {
    for (const era of [1,2,3] as const) art.add(unitArt(faction,era))
  }
  return art
}
