export const economy = {
  gold: 500, workers: 4, initialPopulationLimit: 7, capacity: 10, mineGold: 10000, gatherTime: 1.65, depositTime: 0.5
}
export const buildings = {
  main: { hp: 1250, radius: 76, cost: 0, time: 0, trains: 'worker' },
  house: { hp: 300, radius: 32, cost: 60, time: 6, trains: null, housing: 5 },
  military: { hp: 650, radius: 55, cost: 150, time: 10, trains: 'melee' },
  archery: { hp: 650, radius: 55, cost: 150, time: 10, trains: 'ranged' }
} as const
export const world = {
  width: 2100, height: 1320, edge: 44,
  home: { x: 315, y: 660 },
  gold: { x: 511, y: 463 },
  centerGold: { x: 1050, y: 660 },
  mineRadius: 54,
  rocks: [{ x: 808, y: 378, radius: 66 }, { x: 750, y: 880, radius: 48 }],
  workerStart: { x: 443, y: 612 }, workerSpacing: 36
}
export const rules = {
  step: 1 / 30, detection: 190, chase: 340, interaction: 10,
  buildingGap: 48, houseGap: 34, formationGap: 42, foundationHp: 0.15,
  defaultView: 1000, maxZoom: 2.3, cameraSpeed: 690
}
export const fall = { landing: .45, rest: 5, fade: 1 }
export const ai = {
  workers: 7, thinkTime: 0.6, buildAfter: 6,
  sites: { military: { x: 1540, y: 557 }, archery: { x: 1540, y: 360 } },
  wave: { melee: 4, ranged: 3 }
}
