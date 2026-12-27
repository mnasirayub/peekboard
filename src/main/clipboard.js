'use strict'

const { clipboard, nativeImage } = require('electron')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const platform = require('./platform')
const { MB } = require('./history')

const LIMIT = 100 * MB
// Formatting (HTML, RTF) is kept beside the plain text only while it is small.
const RICH_LIMIT = 8 * MB
const MAX_ENTRIES = 20000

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
 * Where the system can say how big something is, that is checked before it is read, so an
 * oversized copy never enters this process. Elsewhere it is read, measured, and dropped.
 */
async function capture() {
  const probe = platform.clip
  if (probe.isPrivate()) return { skip: 'private' }

  const paths = probe.files()
  if (paths.length) {
    const bytes = await measure(paths, LIMIT)
    if (bytes > LIMIT) return { skip: 'too-big' }
    return { item: { kind: 'files', key: 'f:' + hash(paths.join('\n')), paths, bytes } }
  }

  const textBytes = probe.textBytes() // null: unknown until read
  if (textBytes !== null && textBytes > LIMIT) return { skip: 'too-big' }
  if (textBytes === null || textBytes > 2) {
    const text = clipboard.readText()
    const bytes = Buffer.byteLength(text, 'utf16le')
    if (bytes > LIMIT) return { skip: 'too-big' }
    if (text.trim()) {
      const item = { kind: 'text', key: 't:' + hash(text), text, bytes }
      const html = rich('html', probe, () => clipboard.readHTML())
      const rtf = rich('rtf', probe, () => clipboard.readRTF())
      if (html) item.html = html
      if (rtf) item.rtf = rtf
      return { item }
    }
  }

  if (probe.hasImage()) {
    if (probe.imageBytes() > LIMIT) return { skip: 'too-big' }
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

/** The formatted version of a text copy, kept only while it is small. */
function rich(kind, probe, read) {
  const known = probe.richBytes(kind)
  if (known !== null) return known && known <= RICH_LIMIT ? read() : ''
  const value = read()
  return value && Buffer.byteLength(value, 'utf16le') <= RICH_LIMIT ? value : ''
}

/** Put an item back on the clipboard. */
function write(item) {
  if (item.kind === 'files') {
    const paths = item.paths.filter((file) => fs.existsSync(file))
    if (!paths.length) return { ok: false, reason: 'missing' }
    return { ok: platform.clip.writeFiles(paths), reason: 'busy' }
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
