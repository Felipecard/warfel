import type Phaser from 'phaser'

// Um mapa de sombra por silhueta. Reutilizado pelas instâncias da mesma arte.
export function shadowKey(scene: Phaser.Scene, image: Phaser.GameObjects.Image, tall = false) {
  const f = image.frame
  const key = 'shade-' + image.texture.key + '-' + f.name + (tall ? '-tall' : '')
  if (!scene.textures.exists(key)) {
    const unit = image.texture.key.startsWith('actors-')
    const scale = unit ? .25 : 1
    const ctx = scene.textures.createCanvas(key, 512*scale, 256*scale)!.context
    ctx.save()
    ctx.scale(scale,scale)
    ctx.translate(320,128)
    // Cada unidade projeta uma sombra curta à esquerda.
    if (unit) ctx.transform(1,0,.43,.25,0,0)
    else ctx.transform(1,0,tall ? .74 : .52,.37,0,0)
    ctx.drawImage(f.source.image as HTMLImageElement,f.cutX,f.cutY,f.cutWidth,f.cutHeight,
      -128,tall ? -233 : -186,256,256)
    ctx.restore()
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = '#17191c'
    ctx.fillRect(0,0,512,256)
  }
  return key
}

export function shadowOf(scene: Phaser.Scene, image: Phaser.GameObjects.Image, tall = false) {
  const key = shadowKey(scene,image,tall)
  const size = image.displayWidth
  return scene.add.image(0,0,key).setDisplaySize(size*2,size)
    .setOrigin(.625,.5).setDepth(1).setAlpha(.38)
}
