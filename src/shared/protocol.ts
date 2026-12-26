import { z } from 'zod'
import { buildable, factionIds } from '../config/factions'
import { rules, world } from '../config/rules'
import type { Cue, Visual } from './battle'

export const roomName = 'duel'
export const patchMs = 1000/15
export const tickRate = Math.round(1/rules.step)
export type Feedback = { visuals: Visual[]; sounds: Cue[] }

const id = z.int().positive()
const ids = z.array(id).min(1).max(256).refine(list => new Set(list).size === list.length)
const x = z.number().min(0).max(world.width)
const y = z.number().min(0).max(world.height)

// Nenhum comando leva o dono ou atributos da entidade. A sessão identifica o lado.
export const commandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('SELECT_FACTION'), faction: z.enum(factionIds) }),
  z.strictObject({ type: z.literal('READY'), ready: z.boolean() }),
  z.strictObject({ type: z.literal('MOVE'), unitIds: ids, targetX: x, targetY: y }),
  z.strictObject({ type: z.literal('ATTACK'), unitIds: ids, targetEntityId: id }),
  z.strictObject({ type: z.literal('GATHER'), workerIds: ids, mineId: id }),
  z.strictObject({ type: z.literal('BUILD'), workerId: id, buildingType: z.enum(buildable), x, y }),
  z.strictObject({ type: z.literal('RESUME_BUILD'), workerId: id, buildingId: id }),
  z.strictObject({ type: z.literal('TRAIN_UNIT'), buildingId: id, unitType: z.enum(['worker','melee','ranged']) }),
  z.strictObject({ type: z.literal('ADVANCE_ERA'), buildingId: id }),
  z.strictObject({ type: z.literal('CANCEL_UNIT'), buildingId: id, index: z.int().min(0).max(rules.queueLimit - 1) }),
  z.strictObject({ type: z.literal('SET_RALLY'), buildingId: id, x, y })
])
export type Command = z.infer<typeof commandSchema>
export type PlayCommand = Exclude<Command,{ type:'SELECT_FACTION' | 'READY' }>
