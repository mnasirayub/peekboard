'use strict'

const MB = 1024 * 1024
const MAX_ITEMS = 15

/**
 * The copy queue: newest first, a fixed number of slots, and a size limit per item.
 * It lives in this process's memory and nowhere else, which is what makes it vanish
 * when the PC restarts. Nothing in here may ever write an item to disk.
 */
class History {
  constructor({ max = MAX_ITEMS, maxBytes = 100 * MB } = {}) {
    this.items = []
    this.maxBytes = maxBytes
    this.seq = 0
    this.setMax(max)
  }

  get size() {
    return this.items.length
  }

  /** Change how many copies are kept. Returns the ones that no longer fit. */
  setMax(max) {
    const wanted = Number.isFinite(max) ? Math.floor(max) : MAX_ITEMS
    this.max = Math.min(MAX_ITEMS, Math.max(1, wanted))
    return this.items.splice(this.max)
  }

  /**
   * `item` needs `key` (identity of the content) and `bytes`. Copying something already
   * in the queue moves it to the front rather than spending a second slot on it.
   */
  add(item) {
    if (!item || !item.key) return { added: false, reason: 'empty' }
    if (item.bytes > this.maxBytes) return { added: false, reason: 'too-big' }

    const at = this.items.findIndex((existing) => existing.key === item.key)
    if (at >= 0) {
      const [existing] = this.items.splice(at, 1)
      existing.at = Date.now()
      this.items.unshift(existing)
      return { added: true, duplicate: true, item: existing, evicted: [] }
    }

    const stored = { ...item, id: ++this.seq, at: Date.now() }
    this.items.unshift(stored)
    return { added: true, duplicate: false, item: stored, evicted: this.items.splice(this.max) }
  }

  get(id) {
    return this.items.find((item) => item.id === id)
  }

  /** Move an item to the front, as when it is pasted again. */
  touch(id) {
    const at = this.items.findIndex((item) => item.id === id)
    if (at < 0) return undefined
    const [item] = this.items.splice(at, 1)
    this.items.unshift(item)
    return item
  }

  remove(id) {
    const at = this.items.findIndex((item) => item.id === id)
    if (at < 0) return false
    this.items.splice(at, 1)
    return true
  }

  clear() {
    this.items = []
  }

  list() {
    return this.items.slice()
  }
}

module.exports = { History, MB, MAX_ITEMS }
