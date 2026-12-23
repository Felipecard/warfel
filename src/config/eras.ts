import type { Role, UnitStats } from './factions'

// Bônus totais em relação à primeira era, sem acumular arredondamentos.
export const eras = {
  1: { number: 1, title: 'Era I', name: 'Acampamento', bonus: 0 },
  2: { number: 2, title: 'Era II', name: 'Vila', bonus: 20, cost: 500, time: 20 },
  3: { number: 3, title: 'Era III', name: 'Fortaleza', bonus: 40, cost: 1000, time: 35 }
} as const
export type Era = keyof typeof eras

export function nextEra(era: Era) {
  return era === 1 ? eras[2] : era === 2 ? eras[3] : undefined
}

export function upgraded(base: number, era: Era) {
  return Math.round(base * (100 + eras[era].bonus) / 100)
}

export function troopStats(base: UnitStats, role: Role, era: Era): UnitStats {
  if (role === 'worker' || era === 1) return base
  return { ...base, hp: upgraded(base.hp,era), damage: upgraded(base.damage,era) }
}
