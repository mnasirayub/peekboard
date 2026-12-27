'use strict'

const { clipboard, nativeImage } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const win32 = require('./win32')
const { MB } = require('./history')

const LIMIT = 100 * MB
// Formatting (HTML, RTF) is kept beside the plain text only while it is small.
const RICH_LIMIT = 8 * MB
const MAX_ENTRIES = 20000
const { CF } = win32

const hash = (data) => crypto.createHash('sha1').update(data).digest('base64')

/**
 * Total size of some files and folders. Stops as soon as the total passes `limit`,
 * so copying a huge folder does not walk all of it.
 */
async function measure(paths, limit) {
  let total = 0
  let seen = 0
  const pending = paths.slice()
  while (pending.length) {
    const current = pending.pop()
    let stat
    try {
      stat = await fs.promises.lstat(current)
    } catch {
      continue
    }
    if (stat.isDirectory()) {
      try {
        for (const name of await fs.promises.readdir(current)) pending.push(path.join(current, name))
      } catch {
        // A folder we may not read counts as empty.
      }
    } else {
      total += stat.size
    }
    if (total > limit || ++seen > MAX_ENTRIES) return Infinity
  }
  return total
}

/**
 * Read what is on the clipboard right now.
 * Returns `{ item }`, `{ skip: 'too-big' | 'private' }`, or `null` when there is nothing to keep.
 * Sizes are checked before anything is read, so an oversized copy never enters this process.
 */
async function capture() {
  // Password managers mark what they copy so that history tools leave it alone.
  if (win32.hasFormat('ExcludeClipboardContentFromMonitorProcessing')) return { skip: 'private' }
  if (win32.readDword('CanIncludeInClipboardHistory') === 0) return { skip: 'private' }

  if (win32.hasFormat(CF.HDROP)) {
    const paths = win32.readFiles()
    if (paths.length) {
      const bytes = await measure(paths, LIMIT)
      if (bytes > LIMIT) return { skip: 'too-big' }
      return { item: { kind: 'files', key: 'f:' + hash(paths.join('\n')), paths, bytes } }
    }
  }

  const textBytes = win32.formatSize(CF.UNICODETEXT)
  if (textBytes > LIMIT) return { skip: 'too-big' }
  if (textBytes > 2) {
    const text = clipboard.readText()
    if (text.trim()) {
      const item = { kind: 'text', key: 't:' + hash(text), text, bytes: Buffer.byteLength(text, 'utf16le') }
      const html = win32.formatSize('HTML Format')
      const rtf = win32.formatSize('Rich Text Format')
      if (html && html <= RICH_LIMIT) item.html = clipboard.readHTML()
      if (rtf && rtf <= RICH_LIMIT) item.rtf = clipboard.readRTF()
      return { item }
    }
  }

  if (win32.hasFormat(CF.DIB) || win32.hasFormat(CF.DIBV5) || win32.hasFormat(CF.BITMAP)) {
    if (win32.formatSize(CF.DIB) > LIMIT) return { skip: 'too-big' }
    const image = clipboard.readImage()
    if (!image.isEmpty()) {
      const png = image.toPNG()
      if (png.length > LIMIT) return { skip: 'too-big' }
      const { width, height } = image.getSize()
      const scale = Math.min(1, 80 / height, 160 / width)
      const thumb = image
        .resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), quality: 'good' })
        .toDataURL()
      return { item: { kind: 'image', key: 'i:' + hash(png), png, width, height, bytes: png.length, thumb } }
    }
  }

  return null
}

/** Put an item back on the clipboard. `owner` is our window's HWND. */
function write(item, owner) {
  if (item.kind === 'files') {
    const paths = item.paths.filter((file) => fs.existsSync(file))
    if (!paths.length) return { ok: false, reason: 'missing' }
    return { ok: win32.writeFiles(owner, paths), reason: 'busy' }
  }
  if (item.kind === 'image') {
    clipboard.writeImage(nativeImage.createFromBuffer(item.png))
    return { ok: true }
  }
  const data = { text: item.text }
  if (item.html) data.html = item.html
  if (item.rtf) data.rtf = item.rtf
  clipboard.write(data)
  return { ok: true }
}

module.exports = { capture, write, measure, LIMIT }
