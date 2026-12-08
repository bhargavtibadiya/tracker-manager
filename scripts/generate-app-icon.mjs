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
  <rect x="100" y="100" width="824" height="824" rx="185" fill="#111111"/>
  <g transform="translate(206,206) scale(25)" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <path d="M22 12a1 1 0 0 1-10 0 1 1 0 0 0-10 0"/>
    <path d="M7 20.7a1 1 0 1 1 5-8.7 1 1 0 1 0 5-8.6"/>
    <path d="M7 3.3a1 1 0 1 1 5 8.6 1 1 0 1 0 5 8.6"/>
    <circle cx="12" cy="12" r="10"/>
  </g>
</svg>`

// ─── macOS menu-bar template icons ────────────────────────────────────────────
// "Petals": a ring of 8 dots. Black + alpha only, no background; macOS tints
// them for light/dark menu bars. Stopped = hollow dots, running = solid dots.
const PETAL_COUNT = 8
const PETAL_RING_RADIUS = 8.6
const petals = (solid) =>
  Array.from({ length: PETAL_COUNT }, (_, i) => {
    const angle = (i * 360) / PETAL_COUNT
    const x = (12 + PETAL_RING_RADIUS * Math.cos((angle * Math.PI) / 180)).toFixed(2)
    const y = (12 + PETAL_RING_RADIUS * Math.sin((angle * Math.PI) / 180)).toFixed(2)
    return solid
      ? `<circle cx="${x}" cy="${y}" r="2.8" fill="#000"/>`
      : `<circle cx="${x}" cy="${y}" r="2.2" fill="none" stroke="#000" stroke-width="1.5"/>`
  }).join('')
const trayTemplateSvg = (solid) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${petals(solid)}</svg>`
const TRAY_TEMPLATE_STOPPED = trayTemplateSvg(false)
const TRAY_TEMPLATE_RUNNING = trayTemplateSvg(true)

// ─── Constant Watch tray icons — "Orbit" ─────────────────────────────────────
// Off = two hollow concentric rings, on = ring + solid disc. Chosen by the
// user (2026-12-08) from the 2026-12-07 candidates set as option #4, kept
// visually distinct from the Automation "Petals" ring.
const orbitGlyph = (running, ink) =>
  `<circle cx="12" cy="12" r="9.5" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>` +
  (running
    ? `<circle cx="12" cy="12" r="5.5" fill="${ink}"/>`
    : `<circle cx="12" cy="12" r="4.5" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>`)
const trayWatchTemplateSvg = (running) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">${orbitGlyph(running, '#000')}</svg>`
const TRAY_WATCH_TEMPLATE_STOPPED = trayWatchTemplateSvg(false)
const TRAY_WATCH_TEMPLATE_RUNNING = trayWatchTemplateSvg(true)
// Coloured variant for Windows/Linux: same rounded-square body and glyph
// placement as the app icon, Orbit glyph in white on the status colour.
const trayWatchSvg = (running, bg) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256" fill="none">` +
  `<rect width="256" height="256" rx="48" fill="${bg}"/>` +
  `<g transform="translate(32,32) scale(8)">${orbitGlyph(running, '#ffffff')}</g></svg>`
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

  // ── Constant Watch tray icons — Orbit, running + stopped ─────────────────
  for (const [label, running, bg] of [
    ['watch-running', true, TRAY_BG_RUNNING],
    ['watch-stopped', false, TRAY_BG_STOPPED],
  ]) {
    const traySvg = trayWatchSvg(running, bg)
    fs.writeFileSync(path.join(OUT_DIR, `tray-${label}.png`), renderPng(traySvg, 32))
    fs.writeFileSync(path.join(OUT_DIR, `tray-${label}@2x.png`), renderPng(traySvg, 64))
    console.log(`✓ tray-${label}.png / @2x  (watch)`)

    const templateSvg = running ? TRAY_WATCH_TEMPLATE_RUNNING : TRAY_WATCH_TEMPLATE_STOPPED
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
