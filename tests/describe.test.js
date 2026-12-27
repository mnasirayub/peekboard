'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { describe, formatBytes } = require('../src/main/describe')

test('formatBytes', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(900), '900 B')
  assert.equal(formatBytes(1536), '1.5 KB')
  assert.equal(formatBytes(5 * 1024 * 1024), '5 MB')
  assert.equal(formatBytes(100 * 1024 * 1024), '100 MB')
})

test('text is previewed on one line and never sent whole', () => {
  const text = '  hello\r\n\tworld  ' + 'x'.repeat(5000)
  const d = describe({ id: 1, at: 5, kind: 'text', text, bytes: text.length * 2 })
  assert.equal(d.id, 1)
  assert.equal(d.kind, 'text')
  assert.ok(d.title.startsWith('hello world xxx'))
  assert.ok(d.title.length <= 160)
  assert.equal(d.meta, '5,017 characters · 2 lines')
  assert.equal(d.text, undefined)
})

test('one line of text says so', () => {
  assert.equal(describe({ kind: 'text', text: 'a', bytes: 2 }).meta, '1 character')
  assert.equal(describe({ kind: 'text', text: 'a\nb\nc', bytes: 10 }).meta, '5 characters · 3 lines')
})

test('files show the name, the count and the folder', () => {
  const one = describe({ kind: 'files', paths: ['C:\\Users\\me\\report.pdf'], bytes: 2048 })
  assert.equal(one.title, 'report.pdf')
  assert.equal(one.meta, '2 KB · C:\\Users\\me')
  const many = describe({ kind: 'files', paths: ['D:\\a\\one.txt', 'D:\\a\\two.txt', 'D:\\a\\three'], bytes: 10 })
  assert.equal(many.title, 'one.txt + 2 more')
  assert.equal(many.meta, '3 items · 10 B · D:\\a')
})

test('images show their dimensions and carry only the thumbnail', () => {
  const d = describe({ kind: 'image', png: Buffer.alloc(9), thumb: 'data:x', width: 1920, height: 1080, bytes: 2048 })
  assert.equal(d.title, 'Image 1920 × 1080')
  assert.equal(d.meta, '2 KB')
  assert.equal(d.thumb, 'data:x')
  assert.equal(d.png, undefined)
})
