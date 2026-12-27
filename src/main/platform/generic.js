'use strict'

// Shared by macOS and Linux, where Electron's own clipboard module does most of the work.

const { clipboard } = require('electron')
const crypto = require('node:crypto')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const formats = () => {
  try {
    return clipboard.availableFormats()
  } catch {
    return []
  }
}

/**
 * A fingerprint of what is on the clipboard, for systems that cannot say "it changed".
 * Long text is sampled rather than hashed whole, so this stays cheap to call often.
 */
function signature() {
  const list = formats()
  const text = clipboard.readText()
  const sample = text.length <= 4096 ? text : text.slice(0, 2048) + text.slice(-2048)
  let mark = `${list.join('|')}#${text.length}#${crypto.createHash('sha1').update(sample).digest('base64')}`
  if (!text && list.some((format) => format.startsWith('image/'))) {
    const { width, height } = clipboard.readImage().getSize()
    mark += `#${width}x${height}`
  }
  return mark
}

const clip = {
  isPrivate: () => false,
  files: () => [],
  textBytes: () => null,
  richBytes: () => null,
  hasImage: () => formats().some((format) => format.startsWith('image/')),
  imageBytes: () => 0,
  writeFiles: () => false,
}

module.exports = { sleep, formats, signature, clip }
