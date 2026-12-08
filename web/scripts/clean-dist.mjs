// Empties the embedded asset directory before a build while keeping the
// .gitkeep placeholder that lets `go build` work on a clean checkout.
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'internal', 'webui', 'dist')

mkdirSync(dist, { recursive: true })
for (const entry of readdirSync(dist)) {
  if (entry === '.gitkeep') continue
  rmSync(join(dist, entry), { recursive: true, force: true })
}
