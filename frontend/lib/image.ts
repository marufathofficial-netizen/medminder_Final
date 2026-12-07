/** Shrinks a picture in the browser so it can be stored as a small data URL (profile photos ~20 KB, certificates ~200 KB). */
export function resizeImage(file: File, max = 256, quality = 0.82, square = false): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return reject(new Error('Please choose a PNG, JPG or WebP picture'))
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      const c = document.createElement('canvas')
      const ctx = c.getContext('2d')!
      if (square) {
        const side = Math.min(img.width, img.height), sx = (img.width - side) / 2, sy = (img.height - side) / 2
        c.width = c.height = Math.min(max, side)
        ctx.drawImage(img, sx, sy, side, side, 0, 0, c.width, c.height)
      } else {
        const k = Math.min(1, max / Math.max(img.width, img.height))
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
        ctx.drawImage(img, 0, 0, c.width, c.height)
      }
      URL.revokeObjectURL(url)
      resolve(c.toDataURL('image/jpeg', quality))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that picture')) }
    img.src = url
  })
}
