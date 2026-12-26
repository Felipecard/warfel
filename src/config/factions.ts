export type Role = 'worker' | 'melee' | 'ranged'
export const trainingSites = ['military','archery'] as const
export const buildable = ['house', ...trainingSites, 'tower'] as const
export type Buildable = typeof buildable[number]
export type Structure = 'main' | Buildable
export interface UnitStats {
  name: string
  cost: number
  time: number
  hp: number
  damage: number
  speed: number
  range: number
  interval: number
  radius: number
}
export interface FactionConfig {
  name: string
  motto: string
  color: string
  dark: string
  buildings: Record<Structure, string>
  units: Record<Role, UnitStats>
}

// O operário só luta sob ordem direta e causa bem menos dano que um soldado.
const worker = (name: string): UnitStats => ({
  name, cost: 50, time: 8, hp: 50, damage: 4, speed: 98, range: 10, interval: 1.4, radius: 12
})
const melee = (name: string, cost: number, time: number, hp: number, damage: number, speed = 91): UnitStats => ({
  name, cost, time, hp, damage, speed, range: 14, interval: 1, radius: 15
})
const ranged = (name: string, cost: number, time: number, hp: number, damage: number, range: number, speed = 91): UnitStats => ({
  name, cost, time, hp, damage, speed, range, interval: 1.35, radius: 13
})

export const factions = {
  humans: {
    name: 'Humanos', motto: 'Equilíbrio', color: '#519dff', dark: '#16488a',
    buildings: { main: 'Castelo', house: 'Casa', military: 'Quartel', archery: 'Campo de Tiro', tower: 'Torre de Vigia' },
    units: {
      worker: worker('Camponês'),
      melee: melee('Espadachim', 100, 12, 120, 15),
      ranged: ranged('Arqueiro', 125, 13, 75, 18, 184)
    }
  },
  orcs: {
    name: 'Orcs', motto: 'Quantidade', color: '#ff6450', dark: '#982d24',
    buildings: { main: 'Castelo da Horda', house: 'Casa Orc', military: 'Quartel da Horda', archery: 'Tenda dos Arqueiros', tower: 'Torre da Horda' },
    units: {
      worker: worker('Peão Orc'),
      melee: melee('Guerreiro Orc', 75, 8, 90, 12, 107),
      ranged: ranged('Arqueiro Orc', 100, 9, 60, 14, 150, 107)
    }
  },
  elves: {
    name: 'Elfos', motto: 'Qualidade', color: '#6fdc90', dark: '#176044',
    buildings: { main: 'Castelo Ancestral', house: 'Casa Élfica', military: 'Quartel dos Guardiões', archery: 'Campo dos Arqueiros', tower: 'Torre Élfica' },
    units: {
      worker: worker('Servo Élfico'),
      melee: melee('Guardião Élfico', 150, 17, 170, 21),
      ranged: ranged('Arqueira Élfica', 175, 18, 100, 25, 222)
    }
  }
} satisfies Record<string, FactionConfig>
export type Faction = keyof typeof factions
export const factionIds = Object.keys(factions) as Faction[]
