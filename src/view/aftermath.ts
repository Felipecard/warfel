import type * as Phaser from 'phaser'
import { unitArt, visualRadius, type UnitArt } from './unitArt'
import { fall } from '../config/rules'
import type { Fall, Player } from '../game/types'

// Os pés permanecem na mesma linha apesar dos tamanhos diferentes das poses.
const cuts = {
  humans1: { x: [0,362,714,1100,1536], y: [0,350,685,1024], feet: [320,661,994] },
  humans2: { x: [0,374,737,1134,1536], y: [0,350,695,1024], feet: [325,660,995] },
  humans: { x: [0,340,675,1067,1536], y: [0,356,677,1024], feet: [324,648,973] },
  orcs1:  { x: [0,350,692,1064,1536], y: [0,344,680,1024], feet: [318,650,982] },
  orcs2:  { x: [0,330,652,1035,1536], y: [0,350,678,1024], feet: [324,649,970] },
  orcs:   { x: [0,356,728,1102,1536], y: [0,350,695,1024], feet: [314,654,988] },
  elves:  { x: [0,349,691,1077,1536], y: [0,337,678,1024], feet: [313,645,992] }
}
const roles = { worker: 0, melee: 1, ranged: 2 }
export function fallPose(e: Fall) {
  const stage = Math.min(3,Math.floor(3*e.age/fall.landing))
  const alpha = Math.min(1,Math.max(0,(e.duration-e.age)/fall.fade))
  return { stage, alpha, frame: roles[e.role]*4 + stage }
}

export function prepareAftermath(scene: Phaser.Scene, art: ReadonlySet<UnitArt>) {
  for (const faction of art) {
    const sheet = scene.textures.get('queda-' + faction)
    const { x, y, feet } = cuts[faction]
    // O Phaser usa o primeiro quadro registrado ao receber o índice zero.
    // Registre o camponês primeiro que está na última linha.
    for (let role=0;role<3;role++) for (let col=0;col<4;col++) {
      const row = 2-role
      const height = y[row+1]-y[row]
      const frame = sheet.add(role*4+col,0,x[col],y[row],x[col+1]-x[col],height)!
      frame.customPivot = true
      frame.pivotX = .5
      frame.pivotY = (feet[row]-y[row])/height
    }
  }


  for (const [key,color] of [['smoke','#332e29'],['ember','#ff971b'],['dust','#b89b75']]) {
    const ctx = scene.textures.createCanvas(key,64,64)!.context
    const gradient = ctx.createRadialGradient(32,32,0,32,32,32)
    gradient.addColorStop(0,color)
    gradient.addColorStop(1,color+'00')
    ctx.fillStyle = gradient
    ctx.fillRect(0,0,64,64)
  }
}

// Focos de incêndio em relação ao centro de cada telhado, na ordem do atlas.
const hotspots = {
  // Telhado ou plataforma de cada torre.
  torres: Array.from({ length: 9 }, () => [-.04,-.24]),
  'era-1-danos': [
    [-.21,-.07],[-.25,-.02],[-.18,-.14],
    [-.21,-.04],[-.21,-.02],[-.20,-.02],
    [-.11,-.08],[-.07,-.11],[-.08,-.14],
    [-.09,-.16],[-.06,-.15],[-.08,-.16]
  ],
  'era-2-danos': [
    [-.04,-.10],[.04,-.03],[-.05,-.07],
    [-.06,-.10],[-.06,-.14],[-.07,-.12],
    [-.10,-.11],[-.11,-.11],[-.09,-.11],
    [-.12,-.16],[-.15,-.21],[-.13,-.15]
  ],
  danos: [
    [-.15,-.14],[.045,-.25],[.02,-.20],
    [.15,-.19],[.12,-.11],[.035,-.21],
    [-.18,-.22],[-.08,-.01],[.04,-.11],
    [0,-.22],[.05,-.10],[-.07,-.22]
  ]
}

export class Aftermath {
  private images: Phaser.GameObjects.Image[] = []
  private count = 0

  constructor(private scene: Phaser.Scene) {}

  private image(key: string, x: number, y: number, depth: number, alpha: number, frame?: number) {
    let sprite = this.images[this.count]
    if (!sprite) {
      sprite = this.scene.add.image(x,y,key,frame)
      this.images.push(sprite)
    } else if (sprite.texture.key !== key || (frame !== undefined && Number(sprite.frame.name) !== frame)) {
      sprite.setTexture(key,frame)
      if (!sprite.frame.customPivot) sprite.setOrigin(.5)
    }
    this.count++
    return sprite.setPosition(x,y).setDepth(depth).setAlpha(alpha).setFlipX(false).setRotation(0)
  }

  // Flecha com a ponta em (x, y), apontando no ângulo do voo.
  arrow(x: number, y: number, angle: number, length: number) {
    const sprite = this.image('flecha', x, y, y + 150, 1)
    return sprite.setOrigin(1, .5).setScale(length / sprite.width).setRotation(angle)
  }

  finish() {
    while (this.images.length > this.count) this.images.pop()!.destroy()
    this.count = 0
  }

  advance(sprite: Phaser.GameObjects.Image, progress: number) {
    const size = sprite.displayWidth
    for (let i=0;i<10;i++) {
      const p = progress*1.4 - (i*7%10)*.04
      if (p < 0 || p > 1) continue
      const x = sprite.x + size*(i/10-.45)
      const y = sprite.y + size*(.42 - Math.abs(i-4.5)*.035 - p*.64)
      const light = Math.sin(Math.PI*p)
      this.image('ember',x,y,sprite.depth+.1,light).setScale(size*.095/64)
    }
  }

  smolder(sprite: Phaser.GameObjects.Image, index: number, time: number) {
    const size = sprite.displayWidth
    const [dx,dy] = hotspots[sprite.texture.key as keyof typeof hotspots][index]
    const x = sprite.x+dx*size, y = sprite.y+dy*size
    const flicker = Math.sin(13*time)*.12 + Math.sin(21*time)*.08
    this.image('ember',x,y,sprite.depth+.1,.55+flicker).setScale(size*.14/64)
    for (let i=0;i<7;i++) {
      const p = (time*.45+i/7)%1
      const drift = .09*p + .035*Math.sin(time*3-p*6)*p
      this.image('smoke',x+size*drift,y-size*.37*p,sprite.depth+.2,.74*(1-p))
        .setScale(size*(.12+.22*p)/64)
    }
  }

  dust(x: number, y: number, r: number, progress: number, depth: number) {
    for (let i=0;i<8;i++) {
      const angle = i*Math.PI/4
      const spread = r*(.36+progress)
      this.image('dust',x+Math.cos(angle)*spread,y+Math.sin(angle)*spread*.42-progress*r*.5,
        depth,.85*(1-progress)).setScale(r*(1.1+progress)/64)
    }
  }

  body(e: Fall, player: Player, ground: Phaser.GameObjects.Graphics) {
    const { stage, alpha, frame } = fallPose(e)
    const left = e.facing === 'left' || e.facing === 'up'
    const faction = unitArt(player.faction,e.era ?? player.era)
    const r = visualRadius(player.faction,e.radius)
    const x = e.x + (left ? -1 : 1)*r*.55*Math.min(1,e.age/fall.landing)
    const y = e.y + r*.25
    const width = r*(1.38+stage*.54)
    ground.fillStyle(0x211b10,.26*alpha).fillEllipse(x,y,width,.82*r)
    this.image('queda-'+faction,x,y,stage===3 ? 3 : e.y+100,alpha,frame)
      .setScale(r*3.35/({orcs1:425, orcs2:415, orcs:410, humans1:395, humans2:390, humans:385, elves:390}[faction])).setFlipX(left)
    const p = (e.age-fall.landing)/.34
    if (p>=0 && p<1) this.dust(x,y,r*.8,p,4)
  }
}
