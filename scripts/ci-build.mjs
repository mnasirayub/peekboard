// Runs electron-builder for one system and, when it fails on GitHub Actions, repeats the
// end of its output as an annotation so the cause is visible on the run's summary page.
//   node scripts/ci-build.mjs win|mac|linux
import { spawn } from 'node:child_process'

const target = process.argv[2]
const args = {
  win: ['--win', '--dir'],
  mac: ['--mac'],
  linux: ['--linux'],
}[target]
if (!args) {
  console.error('usage: node scripts/ci-build.mjs win|mac|linux')
  process.exit(2)
}

// Building is all this does. Uploading to a release is the workflow's job.
const child = spawn('npx', ['electron-builder', ...args, '--publish', 'never'], { shell: true, stdio: ['ignore', 'pipe', 'pipe'] })
let output = ''
for (const stream of [child.stdout, child.stderr]) {
  stream.on('data', (data) => {
    process.stdout.write(data)
    output = (output + data).slice(-6000)
  })
}
child.on('exit', (code) => {
  if (code && process.env.GITHUB_ACTIONS) {
    const tail = output.trim().split(/\r?\n/).slice(-25).join('%0A')
    console.log(`::error title=Build (${target})::${tail}`)
  }
  process.exit(code ?? 1)
})
