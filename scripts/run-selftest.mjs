// Starts the app with one of its development scripts driving it:
//   (no argument)  the full Windows self-test; screenshots go to ./selftest-output
//   shots          take the README screenshots into ./docs
//   smoke          the short cross-platform check
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const mode = process.argv[2] || ''
const root = fileURLToPath(new URL('..', import.meta.url))
const out =
  process.env.PEEKBOARD_SELFTEST || fileURLToPath(new URL(mode === 'shots' ? '../docs' : '../selftest-output', import.meta.url))
mkdirSync(out, { recursive: true })

const electron = createRequire(import.meta.url)('electron')
// Build servers run as a user that Chromium's sandbox on Linux does not accept.
const flags = process.platform === 'linux' && process.env.CI ? ['--no-sandbox'] : []
const child = spawn(electron, [...flags, root], {
  stdio: 'inherit',
  env: { ...process.env, PEEKBOARD_SELFTEST: out, PEEKBOARD_SELFTEST_MODE: mode },
})
child.on('exit', (code) => process.exit(code ?? 1))
