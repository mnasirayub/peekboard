// Starts the app in self-test mode (screenshots go to ./selftest-output), or with the
// argument "shots" to take the README screenshots into ./docs.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const out =
  process.env.PEEKBOARD_SELFTEST ||
  fileURLToPath(new URL(process.argv[2] === 'shots' ? '../docs' : '../selftest-output', import.meta.url))
mkdirSync(out, { recursive: true })

const electron = createRequire(import.meta.url)('electron')
const child = spawn(electron, [root], {
  stdio: 'inherit',
  env: { ...process.env, PEEKBOARD_SELFTEST: out, PEEKBOARD_SELFTEST_MODE: process.argv[2] || '' },
})
child.on('exit', (code) => process.exit(code ?? 1))
