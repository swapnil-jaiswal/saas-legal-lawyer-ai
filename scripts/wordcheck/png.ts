// The first pages of a PDF as PNG pictures, at 100 dots per inch, drawn by the Chromium that Playwright installed. One
// browser is started for the whole run and one page is reused, so a folder of sixty files does not start sixty
// browsers. The PDF is never played as a document: nothing in it runs, and it is parsed by the app's own pdfjs, inside
// the browser, on bytes read from this machine.
//
// The pictures are for a person or a model to look at afterwards. Nothing here reads text, decides anything or writes
// outside the folder it is given.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'

/** 100 dots per inch, from a page measured in 72nds of an inch. */
export const PNG_DPI = 100
/** The most pages one PDF gives. */
export const PNG_PAGES = 3
/** The height a page is drawn at on the contact sheet. */
const SHEET_PAGE_HEIGHT_PX = 900

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

// The bundle the browser page runs. pdfjs is bundled for the browser, and its worker is carried inside the bundle as
// text and handed to pdfjs as a blob: no other host is asked for a script, and nothing is fetched.
const ENTRY = `
import * as pdfjs from 'pdfjs-dist'
import workerText from 'pdfjs-dist/build/pdf.worker.min.mjs'
pdfjs.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([workerText], { type: 'text/javascript' }))

function bytesOf(base64) {
  const binary = atob(base64)
  const out = new Uint8Array(binary.length)
  for (let at = 0; at < binary.length; at += 1) out[at] = binary.charCodeAt(at)
  return out
}

async function render(base64, scale, mostPages) {
  const task = pdfjs.getDocument({ data: bytesOf(base64), isEvalSupported: false })
  const pdf = await task.promise
  const count = Math.min(mostPages, pdf.numPages)
  const out = []
  try {
    for (let number = 1; number <= count; number += 1) {
      const page = await pdf.getPage(number)
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.ceil(viewport.width))
      canvas.height = Math.max(1, Math.ceil(viewport.height))
      const context = canvas.getContext('2d')
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvasContext: context, viewport, canvas }).promise
      out.push(canvas.toDataURL('image/png'))
      page.cleanup()
    }
  } finally {
    await task.destroy()
  }
  return out
}

async function imageOf(dataUrl) {
  const image = new Image()
  image.src = dataUrl
  await image.decode()
  return image
}

async function contactSheet(dataUrls) {
  const images = []
  for (const dataUrl of dataUrls) images.push(await imageOf(dataUrl))
  const gap = 24
  const label = 28
  const widest = Math.max(
    ...images.map((image) => (image.naturalHeight === 0 ? 0
      : (image.naturalWidth * ${SHEET_PAGE_HEIGHT_PX}) / image.naturalHeight)),
    1)
  const width = images.length * widest + (images.length + 1) * gap
  const height = ${SHEET_PAGE_HEIGHT_PX} + label + gap * 2
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width)
  canvas.height = Math.ceil(height)
  const context = canvas.getContext('2d')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.font = '16px sans-serif'
  context.fillStyle = '#222222'
  images.forEach((image, at) => {
    const x = gap + at * (widest + gap)
    context.drawImage(image, x, gap, widest, ${SHEET_PAGE_HEIGHT_PX})
    context.fillText('Page ' + (at + 1), x, gap + ${SHEET_PAGE_HEIGHT_PX} + label)
  })
  return canvas.toDataURL('image/png')
}

window.arziWordcheck = { render, contactSheet }
`

interface WordcheckPage { render(b64: string, scale: number, mostPages: number): Promise<string[]>
  contactSheet(dataUrls: string[]): Promise<string> }

let bundlePromise: Promise<string> | null = null

/** The page script, bundled once with esbuild (which Vite installs) and kept for the whole run. */
async function browserBundle(): Promise<string> {
  if (bundlePromise !== null) return bundlePromise
  bundlePromise = (async () => {
    const esbuild = await import('esbuild')
    const result = await esbuild.build({
      stdin: { contents: ENTRY, resolveDir: repoRoot, sourcefile: 'wordcheck-png.ts', loader: 'ts' },
      bundle: true, write: false, format: 'iife', platform: 'browser', target: 'chrome120',
      logLevel: 'silent',
      // The worker is carried as text, so the page can make a blob of it and nothing is fetched.
      plugins: [{
        name: 'pdfjs-worker-text',
        setup(build) {
          build.onLoad({ filter: /pdf\.worker\.(min\.)?mjs$/ }, (args) => ({
            contents: readFileSync(args.path, 'utf8'), loader: 'text',
          }))
        },
      }],
    })
    const code = result.outputFiles?.[0]?.text ?? ''
    if (code === '') throw new Error('pages-to-png: esbuild returned no bundle')
    return code
  })()
  return bundlePromise
}

const pngBytes = (dataUrl: string): Uint8Array => {
  const comma = dataUrl.indexOf(',')
  if (!dataUrl.startsWith('data:image/png;base64,') || comma < 0) throw new Error('pages-to-png: the page gave no PNG')
  return new Uint8Array(Buffer.from(dataUrl.slice(comma + 1), 'base64'))
}

const base64Of = (path: string): string => readFileSync(path).toString('base64')

/** One browser and one page, kept open for a whole folder of files. */
export interface Renderer {
  /** The first `PNG_PAGES` pages of one PDF, as PNG bytes in page order. */
  render(path: string, dpi?: number): Promise<Uint8Array[]>
  /** The pages side by side, each with its number under it, in one PNG. */
  sheet(pages: readonly Uint8Array[]): Promise<Uint8Array>
  close(): Promise<void>
}

export async function openRenderer(): Promise<Renderer> {
  const { chromium } = await import('@playwright/test')
  const browser = await chromium.launch({ headless: true })
  const page: Page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })
  await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>')
  await page.addScriptTag({ content: await browserBundle() })
  const ready = await page.evaluate(() =>
    typeof (globalThis as unknown as { arziWordcheck?: unknown }).arziWordcheck === 'object')
  if (!ready) throw new Error('pages-to-png: the page script did not load')
  return {
    render: async (path, dpi = PNG_DPI) => {
      const scale = dpi / 72
      const urls = await page.evaluate(([b64, s, most]) => {
        const holder = globalThis as unknown as { arziWordcheck: WordcheckPage }
        return holder.arziWordcheck.render(b64, s, most)
      }, [base64Of(path), scale, PNG_PAGES] as const)
      return urls.map(pngBytes)
    },
    sheet: async (pages) => {
      const urls = pages.map((one) => `data:image/png;base64,${Buffer.from(one).toString('base64')}`)
      const dataUrl = await page.evaluate((list) => {
        const holder = globalThis as unknown as { arziWordcheck: WordcheckPage }
        return holder.arziWordcheck.contactSheet(list)
      }, urls)
      return pngBytes(dataUrl)
    },
    close: () => browser.close(),
  }
}

/** One PDF rendered on its own: a browser is started and closed around it. */
export async function renderPdf(path: string, options: { dpi?: number } = {}): Promise<Uint8Array[]> {
  const renderer = await openRenderer()
  try {
    return await renderer.render(path, options.dpi ?? PNG_DPI)
  } finally {
    await renderer.close()
  }
}

/** Where a run's pictures go: one folder, beside the PDFs it was made from. */
export const pngFolder = (samplesDir: string): string => join(samplesDir, 'png')
