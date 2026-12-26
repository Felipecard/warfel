export const economy = {
  gold: 500, workers: 4, initialPopulationLimit: 7, capacity: 10, mineGold: 10000,
  // Abaixo deste ouro a mina mostra o monte mais vazio. A metade mostra o intermediário.
  mineLow: 2000, gatherTime: 1.65, depositTime: 0.5
}
export const buildings = {
  main: { hp: 1250, radius: 76, cost: 0, time: 0, trains: 'worker' },
  house: { hp: 300, radius: 32, cost: 60, time: 6, trains: null, housing: 5 },
  military: { hp: 650, radius: 55, cost: 150, time: 10, trains: 'melee' },
  archery: { hp: 650, radius: 55, cost: 150, time: 10, trains: 'ranged' },
  // Atira sozinha no inimigo mais próximo. Vida e dano crescem com a era.
  tower: { hp: 700, radius: 32, cost: 150, time: 12, trains: null, damage: 18, range: 220, interval: 1.35 }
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
  // Golpe no ar contra quem foge: dispara a menos deste tempo de alcançar o alvo.
  // swing é quanto tempo o atacante fica parado enquanto a lâmina desce.
  whiff: .12, swing: .23,
  buildingGap: 48, queueLimit: 5, houseGap: 34, formationGap: 42, foundationHp: 0.15,
  // Fração da vida máxima recuperada por segundo por um operário consertando.
  repairRate: 0.05,
  defaultView: 1000, maxZoom: 2.3, cameraSpeed: 690,
  // Segundos entre a queda do castelo e o menu de vitória ou derrota.
  resultDelay: 5
}
// Zona da vitória em volta da mina do centro. Desperta em opensAt segundos; depois,
// quem tiver mais unidades de combate dentro dela enche a barra. hold é o total de
// segundos de domínio, somados e não seguidos, para vencer. Ninguém constrói dentro.
export const zone = { x: world.centerGold.x, y: world.centerGold.y, radius: 200, opensAt: 480, warning: 60, hold: 90 }
export const fall = { landing: .45, rest: 5, fade: 1 }
export const ai = {
  // Só conserta quando nenhum soldado inimigo está a esta distância do prédio.
  repairSafety: 260,
  sites: { military: { x: 1540, y: 557 }, archery: { x: 1540, y: 360 } },
  // Torres na frente da base, viradas para o centro do mapa.
  towers: [{ x: 1590, y: 780 }, { x: 1610, y: 470 }],
  // Distância da base em que tropas do jogador disparam a defesa.
  danger: 380,
  // A guarda fica do lado da IA, entre a mina do centro e a base dela.
  guard: { x: 1170, y: 660 },
  // Segundos antes da zona despertar em que o exército vai segurá-la.
  zoneLead: 20
}

// wave: tropas na primeira onda; growth: tropas a mais em cada onda seguinte.
// firstWave: segundos mínimos antes do primeiro ataque.
// adapt: escolhe infantaria ou arqueiros conforme o exército do jogador.
// center: operários minerando a mina do centro; guard: tropas vigiam a mina.
// towers: torres de defesa que a IA constrói depois dos prédios de treino.
export const difficulties = {
  easy:   { name: 'Fácil',   thinkTime: 1.2, workers: 5,  buildAfter: 25, firstWave: 180, wave: 4, growth: 1, maxWave: 7,  adapt: false, center: 0, guard: false, towers: 0 },
  normal: { name: 'Normal',  thinkTime: .6,  workers: 7,  buildAfter: 6,  firstWave: 0,   wave: 7, growth: 1, maxWave: 12, adapt: true,  center: 2, guard: true,  towers: 1 },
  hard:   { name: 'Difícil', thinkTime: .35, workers: 10, buildAfter: 4,  firstWave: 0,   wave: 5, growth: 3, maxWave: 18, adapt: true,  center: 4, guard: true,  towers: 2 }
}
export type Difficulty = keyof typeof difficulties
