'use strict'

// Everything that differs between operating systems sits behind this one interface:
//
//   windowOptions            extra BrowserWindow options
//   setup(win)               once, after the window exists
//   watch(win, on)           start noticing clipboard changes; call on.changed() or on.poll()
//   changeToken()            a value that is different after every clipboard change
//   clip.isPrivate()         marked "do not record" by a password manager
//   clip.files()             paths of copied files and folders
//   clip.textBytes()         size of the text, or null if it cannot be known without reading it
//   clip.richBytes(kind)     size of 'html' or 'rtf', or null if unknown
//   clip.hasImage() / clip.imageBytes()
//   clip.writeFiles(paths)   put files back on the clipboard
//   activeWindow()           a token for the window that has the keyboard, or null
//   isActive(token)          does that window have the keyboard now
//   restore(token)           give it the keyboard back
//   modifiersReleased()      resolves when no Ctrl/Shift/Alt is held
//   paste()                  press the paste shortcut; resolves true if it was sent
//   autostartOn() / setAutostart(on)
//   dispose()

const modules = { win32: './windows', darwin: './mac', linux: './linux' }
module.exports = require(modules[process.platform] || './linux')
