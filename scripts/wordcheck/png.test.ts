import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { PNG_DPI, openRenderer } from './png'

// The pictures: the first three pages of a PDF drawn by the Chromium Playwright installed, at 100 dpi, and a contact
// sheet of them. The PDF is made here, so the test needs no Word. It is a check of a release tool and not of the app,
// so a laptop whose unit tests run before any browser is installed leaves it out. CI never leaves it out: there a missing
// browser fails the test.

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

async function threePages(): Promise<string> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const label of ['Page one of a made-up file', 'Page two of a made-up file', 'Page three']) {
    const page = doc.addPage([595.3, 841.9])
    page.drawText(label, { x: 126, y: 700, size: 14, font })
  }
  const dir = mkdtempSync(join(tmpdir(), 'arzi-wordcheck-png-'))
  const file = join(dir, 'made-up.pdf')
  writeFileSync(file, await doc.save())
  return file
}

/** The width and height in a PNG's own header, in big-endian bytes 16 to 24. */
const sizeOf = (png: Uint8Array): { width: number; height: number } => {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength)
  return { width: view.getUint32(16), height: view.getUint32(20) }
}

describe.skipIf(!process.env.CI && !existsSync(chromium.executablePath()))('pages-to-png', () => {
  it('draws the first three pages at 100 dpi, and one contact sheet of them', async () => {
    const file = await threePages()
    const renderer = await openRenderer()
    try {
      const pages = await renderer.render(file)
      expect(pages).toHaveLength(3)
      for (const page of pages) {
        expect(page.length).toBeGreaterThan(1000)
        expect([...page.slice(0, 8)]).toEqual(PNG_SIGNATURE)
      }
      // A4 at 100 dpi is 827 by 1169 pixels, rounded up to the next whole pixel.
      const first = pages[0]
      if (first === undefined) throw new Error('no page was drawn')
      const size = sizeOf(first)
      expect(size.width).toBe(Math.ceil((595.3 * PNG_DPI) / 72))
      expect(size.height).toBe(Math.ceil((841.9 * PNG_DPI) / 72))
      const sheet = await renderer.sheet(pages)
      expect([...sheet.slice(0, 8)]).toEqual(PNG_SIGNATURE)
      expect(sizeOf(sheet).width).toBeGreaterThan(size.width)
    } finally {
      await renderer.close()
    }
  }, 120_000)
})
