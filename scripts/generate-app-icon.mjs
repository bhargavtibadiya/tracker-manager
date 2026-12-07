// ============================================================================
// Generate Windows/macOS app icon + tray icon assets from public/app-icon.svg
// Run: npm run generate:icons
//
// Outputs:
//   resources/icon.png          — 1024×1024 macOS dock icon (824px body, Apple grid)
//   resources/tray-*Template*.png — macOS menu-bar template icons (18pt @1x/@2x)
//   resources/icon.ico          — multi-size ICO for Windows
//   resources/tray-running.png  — 32×32 tray icon, green bg (automation running)
//   resources/tray-running@2x.png — 64×64 retina variant
//   resources/tray-stopped.png  — 32×32 tray icon, red bg (automation stopped)
//   resources/tray-stopped@2x.png — 64×64 retina variant
// ============================================================================

import { Resvg } from '@resvg/resvg-js'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import pngToIco from 'png-to-ico'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const SVG_PATH = path.join(ROOT, 'public', 'app-icon.svg')
const OUT_DIR = path.join(ROOT, 'resources')
const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
const MAC_ICON_SIZE = 1024

// ─── macOS dock icon ──────────────────────────────────────────────────────────
// Apple's icon grid: on a 1024 canvas the rounded-square body is 824×824,
// centred (100px transparent margin), corner radius ~185. Without this margin
// the dock draws the icon visibly larger than neighbouring icons.
const MAC_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" fill="none">
  <rect x="100" y="100" width="824" height="824" rx="185" fill="#7b2d3b"/>
  <g transform="translate(206,206) scale(25)" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M22 12a1 1 0 0 1-10 0 1 1 0 0 0-10 0"/>
    <path d="M7 20.7a1 1 0 1 1 5-8.7 1 1 0 1 0 5-8.6"/>
    <path d="M7 3.3a1 1 0 1 1 5 8.6 1 1 0 1 0 5 8.6"/>
    <circle cx="12" cy="12" r="10"/>
  </g>
</svg>`

// ─── macOS menu-bar template icons ────────────────────────────────────────────
// Black + alpha only, no background; macOS tints them for light/dark menu bars.
// Stopped = outlined mark. Running = filled disc with the swirl knocked out.
const SWIRL = `<path d="M22 12a1 1 0 0 1-10 0 1 1 0 0 0-10 0"/>
    <path d="M7 20.7a1 1 0 1 1 5-8.7 1 1 0 1 0 5-8.6"/>
    <path d="M7 3.3a1 1 0 1 1 5 8.6 1 1 0 1 0 5 8.6"/>`
const TRAY_TEMPLATE_STOPPED = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
  <g stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none">
    ${SWIRL}
    <circle cx="12" cy="12" r="10"/>
  </g>
</svg>`
const TRAY_TEMPLATE_RUNNING = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">
  <mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
    <rect width="24" height="24" fill="#fff"/>
    <g stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none">
    ${SWIRL}
    </g>
  </mask>
  <circle cx="12" cy="12" r="11" fill="#000" mask="url(#m)"/>
</svg>`
// 18pt glyph sits inside the 22pt menu-bar height, like native icons.
const TRAY_TEMPLATE_SIZE = 18

// ─── Tray icon colours ────────────────────────────────────────────────────────
// #2d6a4f = --color-success (running)
// #9b2335 = --color-error   (stopped)
const TRAY_BG_RUNNING = '#2d6a4f'
const TRAY_BG_STOPPED = '#9b2335'

// ─── Helpers ──────────────────────────────────────────────────────────────────

const renderPng = (svg, size) => {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: size },
  })
  return Buffer.from(resvg.render().asPng())
}

/**
 * Build a tray icon SVG by swapping the background fill of the app-icon SVG.
 * The SVG viewBox stays at 256×256 so resvg scales it to any output size
 * with perfect quality and the correct border-radius proportion.
 */
const buildTraySvg = (sourceSvg, bgColor) => {
  // Replace the first rect's fill with the status colour.
  return sourceSvg.toString().replace(
    /(<rect[^>]*fill=")[^"]*(")/,
    `$1${bgColor}$2`,
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

const main = async () => {
  const svg = fs.readFileSync(SVG_PATH)
  fs.mkdirSync(OUT_DIR, { recursive: true })

  // ── App icon (unchanged) ─────────────────────────────────────────────────
  const pngBuffers = ICO_SIZES.map((size) => renderPng(svg, size))
  const pngMac = renderPng(Buffer.from(MAC_ICON_SVG), MAC_ICON_SIZE)

  fs.writeFileSync(path.join(OUT_DIR, 'icon.png'), pngMac)
  fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), await pngToIco(pngBuffers))
  console.log('✓ icon.png  (1024px, macOS grid padding)')
  console.log('✓ icon.ico  (multi-size)')

  // ── Tray icons — running (green) + stopped (red) ─────────────────────────
  for (const [label, bg] of [['running', TRAY_BG_RUNNING], ['stopped', TRAY_BG_STOPPED]]) {
    const traySvg = buildTraySvg(svg, bg)

    // 1× (32px) and 2× (64px) for retina / high-DPI displays.
    // Electron automatically picks the @2x variant on retina screens when
    // both files exist alongside each other.
    const png32 = renderPng(traySvg, 32)
    const png64 = renderPng(traySvg, 64)

    fs.writeFileSync(path.join(OUT_DIR, `tray-${label}.png`), png32)
    fs.writeFileSync(path.join(OUT_DIR, `tray-${label}@2x.png`), png64)

    console.log(`✓ tray-${label}.png  (32px)`)
    console.log(`✓ tray-${label}@2x.png  (64px, retina)`)
  }

  // ── macOS menu-bar template icons (18pt @1x / @2x) ────────────────────────
  for (const [label, templateSvg] of [['running', TRAY_TEMPLATE_RUNNING], ['stopped', TRAY_TEMPLATE_STOPPED]]) {
    const buf = Buffer.from(templateSvg)
    fs.writeFileSync(path.join(OUT_DIR, `tray-${label}Template.png`), renderPng(buf, TRAY_TEMPLATE_SIZE))
    fs.writeFileSync(path.join(OUT_DIR, `tray-${label}Template@2x.png`), renderPng(buf, TRAY_TEMPLATE_SIZE * 2))
    console.log(`✓ tray-${label}Template.png / @2x  (macOS template)`)
  }
}

main().catch((error) => {
  console.error('Failed to generate icons:', error)
  process.exit(1)
})
