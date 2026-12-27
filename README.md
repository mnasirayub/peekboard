<div align="center">

<img src="docs/banner.png" alt="Peekboard: your clipboard, with a face. 15 copies, zero traces." width="860">

# Peekboard

**Your clipboard, with a face. 15 copies, zero traces.**

A tiny mascot follows your cursor and remembers your last 15 copies (text, images and files).
Everything lives in memory and is gone when you restart. No cloud, no account, no history on disk.

[![license](https://img.shields.io/badge/license-GPL--3.0-blue)](LICENSE)
[![platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078d4)](#install)
[![built with](https://img.shields.io/badge/built%20with-Electron-47848f)](https://www.electronjs.org)
[![mascots](https://img.shields.io/badge/mascots-66-f0731a)](#mascots)

</div>

## Why

Copy one thing, copy another, and the first is gone. Clipboard managers solve that by
remembering everything, forever, in a file on your disk: passwords, tokens and private
messages included.

Peekboard remembers just enough, for just long enough. Fifteen copies, held in memory, and
forgotten the moment the PC restarts. You never have to clear a history, because there is none.

## What it does

<table>
<tr>
<td width="50%" valign="top">

**It follows you.** The mascot trails your cursor at a small distance and looks where you
point. Clicks pass straight through it, it never takes the keyboard, and it steps to the
other side of the cursor near a screen edge.

**It remembers 15 copies.** Text, images and files, newest first. A new copy pushes the
oldest one out. Copying something already in the list moves it to the front.

**It forgets on its own.** Copies live in the app's memory and nowhere else. Quit the app or
restart the PC and they are gone.

**It respects secrets.** Anything a password manager marks as private is never kept.

</td>
<td width="50%" align="center">

<img src="docs/panel.png" alt="The Peekboard panel with seven copied items: a link, an image, files and text" width="360">

</td>
</tr>
</table>

## Install

Peekboard runs on **Windows 10 and 11**. macOS and Linux are planned.

There is no packaged download yet, so for now it is built from source:

```
git clone https://github.com/mnasirayub/peekboard.git
cd peekboard
npm install
npm run package
```

Then open `release/Peekboard-Setup/` and double-click **Setup.cmd**. Setup is per user and
needs no administrator rights. It:

- copies the app to `%LOCALAPPDATA%\Programs\Peekboard`
- adds Start menu and desktop shortcuts
- starts Peekboard with Windows (you can turn this off in the tray menu)
- lists it under **Settings > Apps > Installed apps**, where it can be uninstalled

Peekboard then lives in the notification area, next to the clock. Windows 11 keeps new icons
in the `^` menu; drag the icon onto the taskbar to keep it in view.

<details>
<summary>Why Setup.cmd and not Setup.exe?</summary>

<br>

Windows Smart App Control refuses to run any `.exe` it does not recognise, and a freshly
built, unsigned installer is exactly that. For the same reason Peekboard's `.exe` is
Electron's own file, untouched. So the app installs itself (`--install` / `--uninstall`, see
[`src/main/install.js`](src/main/install.js)), and the icon is carried by the shortcuts, the
tray and the Installed apps entry.

`npm run dist` builds a classic NSIS `Setup.exe`. Building it needs a PC without Smart App
Control, and running it on PCs that have Smart App Control needs a code-signing certificate.

</details>

## Keys

| Where | Key | Does |
|---|---|---|
| Anywhere | `Alt+Shift+V` | Open or close the clipboard |
| Anywhere | `Alt+Shift+M` | Show or hide the mascot |
| Panel | `↑` `↓` `Tab` `Home` `End` | Choose an item |
| Panel | `Enter` | Paste into the window you came from |
| Panel | `1` to `9` | Paste that item straight away |
| Panel | `Shift+Enter` or `Ctrl+C` | Put it on the clipboard without pasting |
| Panel | `Delete` / `Shift+Delete` | Remove one / clear all |
| Panel | `M` | Choose your mascot |
| Panel | `Esc` | Close |

The mouse works too: click a row to paste, `×` to remove, click outside to close. The tray
icon has the rest: pause, clear, mascot, size, keep 10 or 15, and start with Windows.

Shortcuts can be changed in `%APPDATA%\Peekboard\settings.json` under `hotkeys`.

## Mascots

<table>
<tr>
<td width="50%" align="center">

<img src="docs/mascots.png" alt="The mascot chooser: a grid of character names with one being tried on" width="360">

</td>
<td width="50%" valign="top">

Peekboard starts with the retro **tv**. Press `M` in the panel to choose another: the arrow
keys try each one on, and `Enter` makes it yours. The choice is saved.

There are 66 characters. The mascot itself is [peek-mascot](https://github.com/mnasirayub/peek-mascot),
a small web component that watches the cursor, blinks, dozes off when ignored and reacts
when poked.

</td>
</tr>
</table>

## The rules it keeps

- **15 slots, newest first.** You can lower it to 10 in the tray menu.
- **100 MB per copy.** Size is measured before anything is read. Larger copies are refused
  and the mascot tells you. Files are kept as paths, so the files stay where they are; their
  size on disk is what counts.
- **Memory only.** Copies are never written to a file, a cache or a database. The only file
  Peekboard writes is `settings.json`: your mascot, its size and your shortcuts.
- **Private stays private.** Copies marked with `ExcludeClipboardContentFromMonitorProcessing`
  or `CanIncludeInClipboardHistory = 0` are skipped.
- **Paste goes where you were.** `Ctrl+V` is only sent once the window you came from really
  has the keyboard again.

## Honest numbers

- **Memory:** about 150 MB. That is the Electron runtime; Peekboard uses it because the
  mascot is a web component.
- **CPU:** close to zero at rest. While the mouse moves, a few percent of one core.
- **Large copies cost memory.** A 90 MB copy takes 90 MB of RAM until it leaves the queue.
- **The page file.** Windows may move any program's memory to its page file while the PC is
  on. No app can prevent that; nothing Peekboard itself does leaves a copy on disk.

## Development

```
npm install
npm start            run from source
npm test             unit tests: the queue, the geometry, the previews
npm run selftest     drives the real app end to end
npm run shots        retake the README screenshots
npm run social       re-render the banner and the Instagram post
npm run icon         redraw build/icon.ico
npm run package      build the setup folder and zip
```

`npm run selftest` uses the real clipboard and puts its text back afterwards. It only sends
keys when its own test window is in front, so run it while the PC is otherwise idle.

```
src/main/main.js        window, follow loop, panel, tray, shortcuts
src/main/history.js     the 15-slot queue
src/main/follow.js      placement, easing, gaze
src/main/clipboard.js   read and write text, images, files
src/main/win32.js       the Win32 calls Electron lacks, through koffi
src/main/describe.js    previews sent to the panel
src/main/install.js     --install and --uninstall
src/renderer/           the mascot and the panel
vendor/                 the peek-mascot bundle and its sprite sheets
```

If you have [peek-mascot](https://github.com/mnasirayub/peek-mascot) checked out and built in
a `peek-mascot/` folder beside `src/`, `npm run sync` refreshes `vendor/` from it. Without it,
the copy already in `vendor/` is used.

## Roadmap

- macOS and Linux builds
- A signed installer and packaged downloads
- Paste several items at once
- Pinned items that survive the queue, but still not a restart

## Credits and licence

Peekboard is free software under the [GPL-3.0](LICENSE).

The painted mascots in `vendor/mascots` come from
[page-mascot](https://github.com/nilbuild/page-mascot) by Kamran Ahmed, used under the MIT
licence. The notice and licence text are kept beside the images.
