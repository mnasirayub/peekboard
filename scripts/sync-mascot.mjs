// Copies what the app needs out of peek-mascot into vendor/. peek-mascot itself is only read.
//   dist/peek-mascot.global.js  the element
//   demo/mascots/*              the painted characters (with their licence notice)
import { copyFile, cp, mkdir, access, readFile, writeFile } from 'node:fs/promises'

const exists = (url) => access(url).then(() => true, () => false)
const here = (relative) => new URL(relative, import.meta.url)

const bundle = here('../peek-mascot/dist/peek-mascot.global.js')
const sheets = here('../peek-mascot/demo/mascots/')

if (await exists(bundle)) {
  await mkdir(here('../vendor/'), { recursive: true })
  await copyFile(bundle, here('../vendor/peek-mascot.global.js'))
  if (await exists(sheets)) {
    await cp(sheets, here('../vendor/mascots/'), { recursive: true })
    // The notice is written for peek-mascot's demo; keep only what applies to this app.
    const notice = here('../vendor/mascots/NOTICE.md')
    const text = await readFile(notice, 'utf8')
    await writeFile(notice, text.replace(/\n*They are here for the local demo only[\s\S]*$/, '\n'))
  }
  console.log('vendor/ is up to date')
} else if (await exists(here('../vendor/peek-mascot.global.js'))) {
  console.log('peek-mascot/dist not found; keeping the copy already in vendor/')
} else {
  console.error('No mascot bundle. Run "npm install && npm run build" inside peek-mascot/ first.')
  process.exit(1)
}
