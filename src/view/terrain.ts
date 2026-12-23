import { world } from '../config/rules'
import { distance } from '../game/movement'
import type { Battle } from '../shared/battle'
import type { Point } from '../game/types'

const resolution = 1.4
const { width, height } = world

// A mesma variação visual em toda partida, sem afetar a simulação.
function sampler(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

type Context = CanvasRenderingContext2D
function material(scene: Phaser.Scene, ctx: Context, key: string, size: number) {
  const image = scene.textures.get(key).getSourceImage() as HTMLImageElement
  const texture = ctx.createPattern(image, 'repeat')!
  texture.setTransform(new DOMMatrix().scale(size / image.width, size / image.height))
  return texture
}

export class Terrain {
  private ctx: Context
  private soil: CanvasPattern
  private sites = ''
  private mask: Context
  private foliage: Phaser.Textures.Texture

  constructor(scene: Phaser.Scene) {
    const texture = scene.textures.createCanvas('land',width*resolution,height*resolution)!
    this.ctx = texture.context
    this.ctx.scale(resolution,resolution)
    this.foliage = scene.textures.get('arvoredo')
    this.ctx.fillStyle = material(scene,this.ctx,'prado',460)
    this.ctx.fillRect(0,0,width,height)
    this.meadow()
    this.scatter()
    scene.add.image(0,0,'land').setOrigin(0).setDisplaySize(width,height)
    this.mask = scene.textures.createCanvas('trails',width,height)!.context
    this.soil = material(scene,this.mask,'terra',420)
    scene.add.image(0,0,'trails').setOrigin(0)
  }

  // A camada de chão só muda quando uma fundação aparece ou desaparece.
  update(game: Battle) {
    const key = game.buildings.map(b => b.id).join(',')
    if (key === this.sites) return
    this.sites = key
    const mask = this.mask
    mask.clearRect(0,0,width,height)
    const random = sampler(132)
    const junctions: Point[] = []
    const road = (a: Point, b: Point, radius: number, bend: number) => {
      const dx = b.x-a.x, dy = b.y-a.y
      const length = distance(a,b)
      const count = Math.max(1,Math.ceil(length/4))
      for (let i=0; i<=count; i++) {
        const t = i / count
        const drift = Math.sin(t*Math.PI) * (bend + 6*Math.sin(t*7)) / (length || 1)
        const x = a.x + t*dx - drift*dy
        const y = a.y + t*dy + drift*dx
        if (i % 5 === 0) junctions.push({x,y})
        const r = radius*(.74 + .42*random() + .12*Math.sin(i*.25))
        this.patch(mask,x + random()*5,y + random()*5,r,r,.32)
        if (random() < .65) {
          this.patch(mask,x+(random()-.5)*r*2.2,y+(random()-.5)*r*2,r*.66,r*.47,.38)
        }
      }
    }
    const center = world.centerGold
    for (const side of [0,1] as const) {
      const home = game.home(side)
      if (!home) continue
      const mine = game.mines[side]
      const dir = side ? -1 : 1
      const fork = { x: home.x+dir*130, y: home.y+dir*50 }
      const bend = { x: home.x+dir*405, y: home.y-dir*20 }
      road(home,fork,16,22)
      road(fork,bend,14,-9)
      road(bend,{x:center.x,y:center.y+dir*65},13,28)
      road(fork,mine,14,15)
      road({x:home.x+dir*44,y:home.y-dir*27},mine,8,-12)
      road(mine,{x:mine.x+dir*150,y:mine.y-dir*380},9,38)
      road(fork,{x:fork.x-dir*175,y:fork.y+dir*400},11,28)
    }
    road({x:center.x,y:center.y-65},{x:center.x,y:center.y+65},14,-72)
    for (const o of [...game.mines,...game.buildings]) {
      if (o.kind === 'building' && o.type !== 'main' && junctions.length) {
        const gate = {x:o.x+o.radius*.35,y:o.y+o.radius*.72}
        const nearest = junctions.reduce((a,p) => distance(gate,p) < distance(gate,a) ? p : a)
        road(gate,nearest,11,Math.min(26,distance(gate,nearest)*.12))
      }
      const r = o.radius
      for (let i=0;i<24;i++) {
        const angle = random()*Math.PI*2
        const reach = r*(.6+random()*.46)
        const scale = random()*.44+.14
        this.patch(mask,o.x+Math.cos(angle)*reach,o.y+r*.15+Math.sin(angle)*reach*.64,
          r*scale,r*scale*.72,.65)
      }
      this.patch(mask,o.x,o.y+r*.1,r*1.17,r*.8,1)
      this.patch(mask,o.x+r*.52,o.y+r*.61,r*.84,r*.48,.72)
    }
    this.blend(mask,random)
  }

  private meadow() {
    const ctx = this.ctx
    const random = sampler(841)
    ctx.save()
    ctx.globalCompositeOperation = 'color'
    ctx.fillStyle = 'rgba(106,144,64,.48)'
    ctx.fillRect(0,0,width,height)
    ctx.globalCompositeOperation = 'source-over'
    for (let i=0;i<530;i++) {
      const x = random()*width, y = random()*height, r = 15+random()**2*136
      const gradient = ctx.createRadialGradient(x,y,0,x,y,r)
      gradient.addColorStop(0,i%3 === 0 ? '#464c2432' : i%3 === 1 ? '#ebcf834c' : '#8fab3654')
      gradient.addColorStop(1,'transparent')
      ctx.fillStyle = gradient
      ctx.fillRect(x-r,y-r,r*2,r*2)
    }
    ctx.restore()
  }

  private patch(ctx: Context,x: number,y: number,w: number,h: number,opacity: number) {
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(w,h)
    const gradient = ctx.createRadialGradient(0,0,0,0,0,1)
    gradient.addColorStop(0,'#fff')
    gradient.addColorStop(.46,'#ffffffe0')
    gradient.addColorStop(1,'#ffffff00')
    ctx.fillStyle = gradient
    ctx.globalAlpha = opacity
    ctx.fillRect(-1,-1,2,2)
    ctx.restore()
  }

  private blend(mask: Context, random: () => number) {
    // Fragmenta as bordas da trilha em manchas de grama e cascalho.
    const coverage = mask.getImageData(0,0,width,height)
    const data = coverage.data
    for (let i=3;i<data.length;i+=4) {
      const a = data[i]/255
      if (a === 0) continue
      data[i] = 255*(a + (random()-.5)*a*(1-a)*2.8)
    }
    mask.putImageData(coverage,0,0)
    mask.globalCompositeOperation = 'source-in'
    mask.fillStyle = this.soil
    mask.fillRect(0,0,width,height)
    mask.globalCompositeOperation = 'source-over'
  }

  private scatter() {
    const random = sampler(987)
    const ctx = this.ctx
    for (let i=0;i<245;i++) {
      const x = random()*width, y = random()*height
      const index = i%9 === 0 ? 4 : i%3 ? 5 : 3
      const size = 18 + random()**2 * (index === 4 ? 17 : 61)
      const f = this.foliage.get(index)
      ctx.save()
      ctx.translate(x,y)
      if (i%2) ctx.scale(-1,1)
      ctx.drawImage(f.source.image as HTMLImageElement,f.cutX,f.cutY,f.cutWidth,f.cutHeight,0,0,size,size)
      ctx.restore()
    }
  }
}
