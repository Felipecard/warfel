import type * as Phaser from 'phaser'
import { factionIds, type Faction } from '../config/factions'
import { fall } from '../config/rules'
import type { Fall } from '../game/types'

// Os pés permanecem na mesma linha apesar dos tamanhos diferentes das poses.
const cuts = {
  humans: { x: [0,320,660,1030,1448], y: [0,380,720,1086], feet: [356,700,1051] },
  orcs:   { x: [0,315,666,1019,1448], y: [0,390,730,1086], feet: [365,709,1060] },
  elves:  { x: [0,310,643,1010,1448], y: [0,385,720,1086], feet: [363,702,1055] }
}
const roles = { worker: 0, melee: 1, ranged: 2 }
export function fallPose(e: Fall) {
  const stage = Math.min(3,Math.floor(3*e.age/fall.landing))
  const alpha = Math.min(1,Math.max(0,(e.duration-e.age)/fall.fade))
  return { stage, alpha, frame: roles[e.role]*4 + stage }
}

export function prepareAftermath(scene: Phaser.Scene) {
  for (const faction of factionIds) {
    const sheet = scene.textures.get('queda-' + faction)
    const { x, y, feet } = cuts[faction]
    for (let row=0;row<3;row++) for (let col=0;col<4;col++) {
      const height = y[row+1]-y[row]
      const frame = sheet.add(row*4+col,0,x[col],y[row],x[col+1]-x[col],height)!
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
  'era-1-danos': [
    [-.15,-.05],[-.23,.02],[-.18,.02],
    [-.16,-.03],[-.19,.01],[-.21,.04],
    [-.02,-.16],[-.05,-.17],[-.21,-.16],
    [-.04,-.14],[.09,-.2],[.1,-.19]
  ],
  'era-2-danos': [
    [-.11,-.03],[-.09,-.03],[-.02,.07],
    [.14,-.18],[-.09,-.03],[.2,-.13],
    [.17,-.2],[-.03,-.09],[-.04,-.06],
    [-.04,-.05],[.13,-.2],[-.06,-.18]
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
    return sprite.setPosition(x,y).setDepth(depth).setAlpha(alpha).setFlipX(false)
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

  body(e: Fall, faction: Faction, ground: Phaser.GameObjects.Graphics) {
    const { stage, alpha, frame } = fallPose(e)
    const left = e.facing === 'left' || e.facing === 'up'
    const r = e.radius
    const x = e.x + (left ? -1 : 1)*r*.55*Math.min(1,e.age/fall.landing)
    const y = e.y + r*.25
    const width = r*(1.38+stage*.54)
    ground.fillStyle(0x211b10,.26*alpha).fillEllipse(x,y,width,.82*r)
    this.image('queda-'+faction,x,y,stage===3 ? 3 : e.y+100,alpha,frame)
      .setScale(r*3.35/(faction==='orcs' ? 470 : 400)).setFlipX(left)
    const p = (e.age-fall.landing)/.34
    if (p>=0 && p<1) this.dust(x,y,r*.8,p,4)
  }
}
