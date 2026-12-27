'use strict'

// The few Win32 calls Electron does not expose: being told when the clipboard changes,
// measuring what is on it before reading it, file lists, and pasting into another app.

const koffi = require('koffi')

const user32 = koffi.load('user32.dll')
const kernel32 = koffi.load('kernel32.dll')
const shell32 = koffi.load('shell32.dll')

// Handles are passed as plain integers: Electron hands us the HWND as bytes, not a pointer.
const AddClipboardFormatListener = user32.func('bool AddClipboardFormatListener(uintptr_t hwnd)')
const RemoveClipboardFormatListener = user32.func('bool RemoveClipboardFormatListener(uintptr_t hwnd)')
const GetClipboardSequenceNumber = user32.func('uint32_t GetClipboardSequenceNumber()')
const IsClipboardFormatAvailable = user32.func('bool IsClipboardFormatAvailable(uint32_t format)')
const RegisterClipboardFormatW = user32.func('uint32_t RegisterClipboardFormatW(str16 name)')
const OpenClipboard = user32.func('bool OpenClipboard(uintptr_t hwnd)')
const CloseClipboard = user32.func('bool CloseClipboard()')
const EmptyClipboard = user32.func('bool EmptyClipboard()')
const GetClipboardData = user32.func('uintptr_t GetClipboardData(uint32_t format)')
const SetClipboardData = user32.func('uintptr_t SetClipboardData(uint32_t format, uintptr_t handle)')
const GetForegroundWindow = user32.func('uintptr_t GetForegroundWindow()')
const SetForegroundWindow = user32.func('bool SetForegroundWindow(uintptr_t hwnd)')
const IsWindow = user32.func('bool IsWindow(uintptr_t hwnd)')
const GetAsyncKeyState = user32.func('int16_t GetAsyncKeyState(int vk)')
const SendInput = user32.func('uint32_t SendInput(uint32_t count, void *inputs, int size)')

const GlobalSize = kernel32.func('size_t GlobalSize(uintptr_t handle)')
const GlobalAlloc = kernel32.func('uintptr_t GlobalAlloc(uint32_t flags, size_t bytes)')
const GlobalLock = kernel32.func('void *GlobalLock(uintptr_t handle)')
const GlobalUnlock = kernel32.func('bool GlobalUnlock(uintptr_t handle)')
const GlobalFree = kernel32.func('uintptr_t GlobalFree(uintptr_t handle)')
const RtlMoveMemory = kernel32.func('void RtlMoveMemory(void *dest, void *src, size_t bytes)')

const DragQueryFileW = shell32.func('uint32_t DragQueryFileW(uintptr_t drop, uint32_t index, void *buffer, uint32_t chars)')

const CF = { BITMAP: 2, DIB: 8, UNICODETEXT: 13, HDROP: 15, DIBV5: 17 }
const WM_CLIPBOARDUPDATE = 0x031d
const GMEM_MOVEABLE = 0x0002
const VK = { SHIFT: 0x10, CONTROL: 0x11, ALT: 0x12, LWIN: 0x5b, RWIN: 0x5c, V: 0x56 }

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** The HWND inside the Buffer that `BrowserWindow.getNativeWindowHandle()` returns. */
function hwndOf(buffer) {
  return buffer.length >= 8 ? buffer.readBigUInt64LE(0) : BigInt(buffer.readUInt32LE(0))
}

const formatIds = new Map()
function formatId(format) {
  if (typeof format === 'number') return format
  if (!formatIds.has(format)) formatIds.set(format, RegisterClipboardFormatW(format))
  return formatIds.get(format)
}

function hasFormat(format) {
  return IsClipboardFormatAvailable(formatId(format))
}

/**
 * Run `fn` with the clipboard open. Only one program can have it open at a time, so
 * this waits briefly for whoever else has it. Returns `fallback` if it never frees up.
 */
function withClipboard(owner, fn, fallback) {
  for (let attempt = 0; attempt < 8; attempt++) {
    if (OpenClipboard(owner)) {
      try {
        return fn()
      } finally {
        CloseClipboard()
      }
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 12)
  }
  return fallback
}

/** Bytes a format takes on the clipboard, without copying it into this process. */
function formatSize(format) {
  const id = formatId(format)
  if (!IsClipboardFormatAvailable(id)) return 0
  return withClipboard(0, () => {
    const handle = GetClipboardData(id)
    return handle ? Number(GlobalSize(handle)) : 0
  }, 0)
}

/** A format whose whole content is one 32-bit number, or `null`. */
function readDword(format) {
  const id = formatId(format)
  if (!IsClipboardFormatAvailable(id)) return null
  return withClipboard(0, () => {
    const handle = GetClipboardData(id)
    if (!handle || Number(GlobalSize(handle)) < 4) return null
    const pointer = GlobalLock(handle)
    if (!pointer) return null
    try {
      return koffi.decode(pointer, 'uint32_t')
    } finally {
      GlobalUnlock(handle)
    }
  }, null)
}

/** Full paths of the files and folders on the clipboard (what Explorer's Copy puts there). */
function readFiles() {
  if (!IsClipboardFormatAvailable(CF.HDROP)) return []
  return withClipboard(0, () => {
    const drop = GetClipboardData(CF.HDROP)
    if (!drop) return []
    const count = DragQueryFileW(drop, 0xffffffff, null, 0)
    const paths = []
    for (let index = 0; index < count; index++) {
      const chars = DragQueryFileW(drop, index, null, 0)
      const buffer = Buffer.alloc((chars + 1) * 2)
      DragQueryFileW(drop, index, buffer, chars + 1)
      paths.push(buffer.toString('utf16le', 0, chars * 2))
    }
    return paths
  }, [])
}

/** Put a list of files on the clipboard so Explorer, mail clients and so on can paste them. */
function writeFiles(owner, paths) {
  // DROPFILES header (20 bytes), then each path NUL-terminated, then one more NUL.
  const list = Buffer.from(paths.join('\0') + '\0\0', 'utf16le')
  const data = Buffer.alloc(20 + list.length)
  data.writeUInt32LE(20, 0) // pFiles: where the list starts
  data.writeUInt32LE(1, 16) // fWide: the list is UTF-16
  list.copy(data, 20)

  const handle = GlobalAlloc(GMEM_MOVEABLE, data.length)
  if (!handle) return false
  const pointer = GlobalLock(handle)
  if (!pointer) {
    GlobalFree(handle)
    return false
  }
  RtlMoveMemory(pointer, data, data.length)
  GlobalUnlock(handle)

  const done = withClipboard(owner, () => {
    EmptyClipboard()
    // On success the clipboard owns the memory and it must not be freed here.
    return Boolean(SetClipboardData(CF.HDROP, handle))
  }, false)
  if (!done) GlobalFree(handle)
  return done
}

const isDown = (vk) => (GetAsyncKeyState(vk) & 0x8000) !== 0

/** Resolves once no modifier key is held, or after `timeout` ms. */
async function modifiersReleased(timeout = 1500) {
  const until = Date.now() + timeout
  while (Date.now() < until) {
    if (![VK.SHIFT, VK.CONTROL, VK.ALT, VK.LWIN, VK.RWIN].some(isDown)) return true
    await sleep(15)
  }
  return false
}

function key(buffer, index, vk, up) {
  const at = index * 40 // sizeof(INPUT) on 64-bit Windows
  buffer.writeUInt32LE(1, at) // INPUT_KEYBOARD
  buffer.writeUInt16LE(vk, at + 8)
  buffer.writeUInt32LE(up ? 2 : 0, at + 12) // KEYEVENTF_KEYUP
}

/** Press Ctrl+V in whichever window has the keyboard. */
function sendPaste() {
  const inputs = Buffer.alloc(40 * 4)
  key(inputs, 0, VK.CONTROL, false)
  key(inputs, 1, VK.V, false)
  key(inputs, 2, VK.V, true)
  key(inputs, 3, VK.CONTROL, true)
  return SendInput(4, inputs, 40) === 4
}

module.exports = {
  CF,
  WM_CLIPBOARDUPDATE,
  hwndOf,
  listen: (hwnd) => AddClipboardFormatListener(hwnd),
  unlisten: (hwnd) => RemoveClipboardFormatListener(hwnd),
  sequence: () => GetClipboardSequenceNumber(),
  hasFormat,
  formatSize,
  readDword,
  readFiles,
  writeFiles,
  foreground: () => GetForegroundWindow(),
  focus: (hwnd) => Boolean(hwnd) && IsWindow(hwnd) && SetForegroundWindow(hwnd),
  modifiersReleased,
  sendPaste,
}
