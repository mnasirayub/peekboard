'use strict'

// Draws the app icon from the painted tv mascot and writes build/icon.ico (Windows) and build/icon.png (1024 px, macOS and Linux).
// Run with: npm run icon   (it is an Electron script, because it needs a canvas)

const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, '..')
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]

// Runs in the page. A warm rounded tile with a clipboard clip, and the mascot on it.
async function draw(sizes) {
  const sheet = new Image()
  sheet.src = '../vendor/mascots/tv-directions.webp'
  await sheet.decode()
  const cell = sheet.naturalWidth / 3 // the middle cell of the 3x3 sheet faces the viewer

  const tile = (ctx, x, y, w, h, r) => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
  }

  return sizes.map((size) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingQuality = 'high'
    const u = size / 256 // everything below is drawn on a 256 grid
    ctx.scale(u, u)
    const small = size < 40

    // The board
    const top = small ? 6 : 26
    const board = ctx.createLinearGradient(0, top, 0, 250)
    board.addColorStop(0, '#34427a')
    board.addColorStop(1, '#151a38')
    tile(ctx, 10, top, 236, 250 - top, small ? 60 : 50)
    ctx.fillStyle = board
    ctx.fill()
    ctx.save()
    ctx.clip()

    // The tv, a little larger when the icon is tiny
    const box = small ? { x: 8, y: 14, s: 240 } : { x: 28, y: 50, s: 200 }
    ctx.drawImage(sheet, cell * 1.17, cell * 1.06, cell * 0.68, cell * 0.68, box.x, box.y, box.s, box.s)
    ctx.restore()

    // The clip
    if (!small) {
      const clip = ctx.createLinearGradient(0, 6, 0, 62)
      clip.addColorStop(0, '#ffb454')
      clip.addColorStop(1, '#f0731a')
      tile(ctx, 84, 6, 88, 56, 18)
      ctx.fillStyle = clip
      ctx.fill()
      tile(ctx, 108, 20, 40, 14, 7)
      ctx.fillStyle = '#151a38'
      ctx.fill()
    }
    return canvas.toDataURL('image/png')
  })
}

function ico(images) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(1, 2) // type: icon
  header.writeUInt16LE(images.length, 4)
  let offset = 6 + 16 * images.length
  const entries = images.map(({ size, png }) => {
    const entry = Buffer.alloc(16)
    entry.writeUInt8(size === 256 ? 0 : size, 0)
    entry.writeUInt8(size === 256 ? 0 : size, 1)
    entry.writeUInt16LE(1, 4) // colour planes
    entry.writeUInt16LE(32, 6) // bits per pixel
    entry.writeUInt32LE(png.length, 8)
    entry.writeUInt32LE(offset, 12)
    offset += png.length
    return entry
  })
  return Buffer.concat([header, ...entries, ...images.map((image) => image.png)])
}

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } })
  await win.loadFile(path.join(root, 'scripts', 'make-icon.html'))
  const urls = await win.webContents.executeJavaScript(`(${draw})(${JSON.stringify([...SIZES, 1024])})`)
  const large = Buffer.from(urls.pop().split(',')[1], 'base64') // macOS and Linux want a big one
  const images = urls.map((url, index) => ({ size: SIZES[index], png: Buffer.from(url.split(',')[1], 'base64') }))
  fs.mkdirSync(path.join(root, 'build'), { recursive: true })
  fs.writeFileSync(path.join(root, 'build', 'icon.ico'), ico(images))
  fs.writeFileSync(path.join(root, 'build', 'icon.png'), large)
  console.log(`build/icon.ico written (${SIZES.join(', ')} px)`)
  app.exit(0)
})
