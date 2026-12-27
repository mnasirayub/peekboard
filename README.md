<div align="center">

<img src="docs/banner.png" alt="Peekboard: your clipboard, with a face. 15 copies, zero traces." width="860">

# Peekboard

**Your clipboard, with a face. 15 copies, zero traces.**

A tiny mascot follows your cursor and remembers your last 15 copies (text, images and files).
Everything lives in memory and is gone when you restart. No cloud, no account, no history on disk.

[![license](https://img.shields.io/badge/license-GPL--3.0-blue)](LICENSE)
[![platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-0078d4)](#install)
[![build](https://github.com/mnasirayub/peekboard/actions/workflows/build.yml/badge.svg)](https://github.com/mnasirayub/peekboard/actions/workflows/build.yml)
[![built with](https://img.shields.io/badge/built%20with-Electron-47848f)](https://www.electronjs.org)
[![mascots](https://img.shields.io/badge/mascots-66-f0731a)](#mascots)

</div>

## Why

Copy one thing, copy another, and the first is gone. Clipboard managers solve that by
remembering everything, forever, in a file on your disk: passwords, tokens and private
messages included.

Peekboard remembers just enough, for just long enough. Fifteen copies, held in memory, and
forgotten the moment the computer restarts. You never have to clear a history, because there is none.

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

Peekboard runs on **Windows 10 and 11**, **macOS** and **Linux (X11)**. Every push is built
for all three by [GitHub Actions](https://github.com/mnasirayub/peekboard/actions/workflows/build.yml);
open the latest run and download the artifact for your system. Tagged versions also appear
under [Releases](https://github.com/mnasirayub/peekboard/releases).

| System | Download | Then |
|---|---|---|
| Windows | `Peekboard-Setup.zip` | Unzip and double-click **Setup.cmd** |
| macOS | `Peekboard-…-mac-arm64.dmg` (Apple silicon) or `…-x64.dmg` (Intel) | Drag Peekboard to Applications |
| Ubuntu / Debian | `Peekboard-…-linux-x64.deb` | `sudo apt install ./Peekboard-*.deb` |
| Other Linux | `Peekboard-…-linux-x64.AppImage` | `chmod +x` it and run |

Peekboard starts with the computer after its first run; you can turn that off in its menu.

### Windows

Setup is per user and needs no administrator rights. It copies the app to
`%LOCALAPPDATA%\Programs\Peekboard`, adds Start menu and desktop shortcuts, and lists it under
**Settings > Apps > Installed apps**, where it can be uninstalled. Peekboard lives in the
notification area next to the clock; Windows 11 keeps new icons in the `^` menu, so drag the
icon onto the taskbar to keep it in view.

<details>
<summary>Why Setup.cmd and not Setup.exe?</summary>

<br>

Windows Smart App Control refuses to run any `.exe` it does not recognise, and a freshly
built, unsigned installer is exactly that. For the same reason Peekboard's `.exe` is
Electron's own file, untouched. So the app installs itself (`--install` / `--uninstall`, see
[`src/main/install.js`](src/main/install.js)), and the icon is carried by the shortcuts, the
tray and the Installed apps entry.

</details>

### macOS

Peekboard lives in the menu bar and has no Dock icon.

- **It is not notarised.** The first time, right-click the app and choose **Open**, or run
  `xattr -cr /Applications/Peekboard.app`.
- **Pasting needs permission.** The first time you paste from the panel, macOS asks you to
  allow Peekboard under **System Settings > Privacy & Security > Accessibility**. Until you
  do, choosing an item puts it on the clipboard and you press `Cmd+V` yourself.
- The shortcuts are the same keys: `Option+Shift+V` and `Option+Shift+M`.

### Linux

- **Use an X11 session for the full experience.** On Wayland (the Ubuntu default) an app is
  not told where the mouse is outside its own windows and may not receive global
  shortcuts, so the mascot can stop following and `Alt+Shift+V` may not fire. Choose
  "Ubuntu on Xorg" at the login screen, or bind a system keyboard shortcut to
  `peekboard --toggle`, which works everywhere.
- **Install `xdotool` to paste for you:** `sudo apt install xdotool` (the `.deb` recommends
  it). Without it, choosing an item puts it on the clipboard and you press `Ctrl+V`.
- **Prefer the `.deb` on Ubuntu 24.04 and later.** An AppImage there needs
  `--no-sandbox`, because of how Ubuntu restricts unprivileged sandboxes.
- The tray icon needs AppIndicator support, which Ubuntu has out of the box.

### How far each one has been tested

Windows is the system Peekboard was built and used on. The macOS and Linux versions are
new: on every push they are built and put through an automated start-up and clipboard
check, but they have not yet had the same hands-on use. Following the mouse, global
shortcuts and pasting into other apps are the parts most worth reporting on if you try them.

### From source

```
git clone https://github.com/mnasirayub/peekboard.git
cd peekboard
npm install
npm start
```

## Keys

| Where | Key | Does |
|---|---|---|
| Anywhere | `Alt+Shift+V` (`Option+Shift+V` on a Mac) | Open or close the clipboard |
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

Shortcuts can be changed under `hotkeys` in `settings.json`: `%APPDATA%\Peekboard` on Windows,
`~/Library/Application Support/Peekboard` on macOS, `~/.config/Peekboard` on Linux.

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
- **100 MB per copy.** Larger copies are refused and the mascot tells you. On Windows the
  size is measured before anything is read. Files are kept as paths, so the files stay where they are; their
  size on disk is what counts.
- **Memory only.** Copies are never written to a file, a cache or a database. The only file
  Peekboard writes is `settings.json`: your mascot, its size and your shortcuts.
- **Private stays private.** Copies a password manager marks as private are skipped:
  `ExcludeClipboardContentFromMonitorProcessing` on Windows, `org.nspasteboard.ConcealedType`
  on macOS, `x-kde-passwordManagerHint` on Linux.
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
npm run smoke        the short cross-platform check that CI runs
npm run selftest     drives the real app end to end (Windows)
npm run shots        retake the README screenshots
npm run social       re-render the README banner
npm run icon         redraw build/icon.ico
npm run package      build the Windows setup folder and zip
npm run build:mac    build the macOS .dmg (on a Mac)
npm run build:linux  build the .AppImage and .deb (on Linux)
```

`npm run selftest` uses the real clipboard and puts its text back afterwards. It only sends
keys when its own test window is in front, so run it while the PC is otherwise idle.

```
src/main/main.js        window, follow loop, panel, tray, shortcuts
src/main/history.js     the 15-slot queue
src/main/follow.js      placement, easing, gaze
src/main/clipboard.js   read and write text, images, files
src/main/platform/      what differs per system: windows.js, mac.js, linux.js
src/main/win32.js       the Win32 calls Electron lacks, through koffi
src/main/describe.js    previews sent to the panel
src/main/install.js     --install and --uninstall (Windows)
src/renderer/           the mascot and the panel
vendor/                 the peek-mascot bundle and its sprite sheets
```

If you have [peek-mascot](https://github.com/mnasirayub/peek-mascot) checked out and built in
a `peek-mascot/` folder beside `src/`, `npm run sync` refreshes `vendor/` from it. Without it,
the copy already in `vendor/` is used.

## Roadmap

- Hands-on testing and polish on macOS and Linux, including Wayland
- Signed and notarised installers
- Paste several items at once
- Pinned items that survive the queue, but still not a restart

## Credits and licence

Peekboard is free software under the [GPL-3.0](LICENSE).

The painted mascots in `vendor/mascots` come from the open-source project
[page-mascot](https://github.com/nilbuild/page-mascot), used under the MIT licence. The
notice and licence text are kept beside the images.
