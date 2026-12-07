// ============================================================================
// Versioned build output for electron-builder.
//
// Every build goes to  release/<version>/b<N>  so repeated builds of the same
// version never overwrite each other:
//   release/1.0.18/b1, release/1.0.18/b2, ...   release/1.0.19/b1, ...
//
// Usage (see package.json scripts):
//   node scripts/build-release.mjs [electron-builder args...]
//   node scripts/build-release.mjs --win
//   node scripts/build-release.mjs --print      # only print the next folder
//
// The version is read from package.json. The next N is one higher than the
// highest existing b<N> folder for that version. The folder is created before
// the build starts, so a failed build still keeps its number.
// ============================================================================

import { spawn } from 'child_process'
import fs from 'fs'
import path from 'path'
import { createRequire } from 'module'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))

// Root output folder: reuse electron-builder's configured one (default "release").
const OUTPUT_ROOT = pkg.build?.directories?.output ?? 'release'
const BUILD_DIR_PATTERN = /^b(\d+)$/

const nextBuildNumber = (versionDir) => {
  if (!fs.existsSync(versionDir)) return 1
  const numbers = fs
    .readdirSync(versionDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => BUILD_DIR_PATTERN.exec(entry.name))
    .filter(Boolean)
    .map((match) => Number(match[1]))
  return numbers.length > 0 ? Math.max(...numbers) + 1 : 1
}

const versionDir = path.join(ROOT, OUTPUT_ROOT, pkg.version)
const buildNumber = nextBuildNumber(versionDir)
const outputRel = path.posix.join(OUTPUT_ROOT, pkg.version, `b${buildNumber}`)
const outputAbs = path.join(ROOT, OUTPUT_ROOT, pkg.version, `b${buildNumber}`)

const args = process.argv.slice(2)

if (args.includes('--print')) {
  console.log(outputRel)
  process.exit(0)
}

const require = createRequire(import.meta.url)
let builderCli
try {
  builderCli = require.resolve('electron-builder/cli.js')
} catch {
  console.error('[build-release] electron-builder is not installed. Run `npm install` first.')
  process.exit(1)
}

fs.mkdirSync(outputAbs, { recursive: true })
console.log(`[build-release] v${pkg.version} build #${buildNumber} -> ${outputRel}`)

const child = spawn(
  process.execPath,
  [builderCli, ...args, `--config.directories.output=${outputRel}`],
  { cwd: ROOT, stdio: 'inherit' },
)
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)))
child.on('error', (err) => {
  console.error(`[build-release] failed to start electron-builder: ${err.message}`)
  process.exit(1)
})
