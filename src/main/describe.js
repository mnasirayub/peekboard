'use strict'

const path = require('node:path')

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB']
  let value = bytes
  let unit = -1
  do {
    value /= 1024
    unit++
  } while (value >= 1024 && unit < units.length - 1)
  return `${+value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`
}

/**
 * What the panel is allowed to know about an item: a short preview, never the content.
 * The content itself stays in the main process.
 */
function describe(item) {
  const base = { id: item.id, at: item.at, kind: item.kind }

  if (item.kind === 'text') {
    const title = item.text.slice(0, 600).replace(/\s+/g, ' ').trim().slice(0, 160)
    const count = item.text.length
    const lines = item.text.split('\n').length
    const meta = `${count.toLocaleString('en-US')} character${count === 1 ? '' : 's'}`
    return { ...base, title, meta: lines > 1 ? `${meta} · ${lines.toLocaleString('en-US')} lines` : meta }
  }

  if (item.kind === 'files') {
    const [first] = item.paths
    const more = item.paths.length - 1
    const parts = [formatBytes(item.bytes), path.win32.dirname(first)]
    if (more) parts.unshift(`${item.paths.length} items`)
    return {
      ...base,
      title: path.win32.basename(first) + (more ? ` + ${more} more` : ''),
      meta: parts.join(' · '),
    }
  }

  return {
    ...base,
    title: `Image ${item.width} × ${item.height}`,
    meta: formatBytes(item.bytes),
    thumb: item.thumb,
  }
}

module.exports = { describe, formatBytes }
