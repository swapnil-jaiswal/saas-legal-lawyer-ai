// The joined file read back the way a court's reader opens it: whether the bookmarks are an outline a reader can walk
// (with the part's own words and the page it starts on, and the annexure's label with its description as decision 6
// asks), and whether the printed number is upright and in the margin on a page turned 90, 180 or 270, where the older
// test looks at 90 only. Brought in from the break-the-code pass and kept green by the finish pass.
// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { FilingSettings, JoinPart } from '@arzi/core/pdfJoinFormat'
import { joinPdfs } from './pdfJoin'

const A4: [number, number] = [595.28, 841.89]

const settings = (over: Partial<FilingSettings> = {}): FilingSettings => ({
  kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false, bookmarks: true, pageNumbers: true,
  numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true, sizeLimitMb: null,
  ...over,
})

const part = async (key: string, words: readonly string[], label: string | null,
  title?: string): Promise<JoinPart> => {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (const word of words) doc.addPage(A4).drawText(word, { x: 50, y: 700, size: 12, font })
  return { key, kind: label === null ? 'main' : 'annexure', label, ...(title === undefined ? {} : { title }),
    pages: words.length, bytes: await doc.save({ useObjectStreams: false }) }
}

describe('the bookmarks of a joined filing, as a reader walks them', () => {
  // Input: a one page document and two annexures, the second with a Hindi label, bookmarks on.
  // Expected: a reader's own outline holds one bookmark per part, in filing order, each opening the page the part
  // begins on, and each titled with the part's own words. A broken outline is a filing whose index does nothing.
  it('gives a walkable outline with every part at its own page and its own words', async () => {
    const out = await joinPdfs({
      parts: [await part('main', ['alphaone'], null),
        await part('a1', ['bravone', 'bravtwo'], 'Annexure Q-1'),
        await part('a2', ['bravthree'], 'अनुसूची क')],
      settings: settings(), mainTitle: 'Petition, Zorvan',
    })
    const pdf = await getDocument({ data: new Uint8Array(out[0]!.bytes) }).promise
    const outline = (await pdf.getOutline()) ?? []
    const pageOf = async (dest: unknown): Promise<number> => {
      const named = typeof dest === 'string' ? await pdf.getDestination(dest) : dest
      if (!Array.isArray(named)) throw new Error('a bookmark points nowhere')
      return (await pdf.getPageIndex(named[0] as never)) + 1
    }
    const walked: [string, number][] = []
    for (const entry of outline) walked.push([entry.title, await pageOf(entry.dest)])
    expect(walked).toEqual([['Petition, Zorvan', 1], ['Annexure Q-1', 2], ['अनुसूची क', 4]])
  })

  // Input: an annexure that carries its label and its description, the way the matter holds them, and a second
  // annexure with a Hindi description. Expected: the bookmark is the label and the description, which is what
  // decision 6 asks for and what bookmarksOf names in the core; neither word is made up by the join.
  it('titles an annexure bookmark with its label and its description', async () => {
    const out = await joinPdfs({
      parts: [await part('main', ['alphaone'], null),
        await part('a1', ['bravone'], 'Annexure Q-1', 'Notice to Zorvan Quillfeather'),
        await part('a2', ['bravtwo'], 'अनुसूची क', 'मिरेल तंडाकर का उत्तर')],
      settings: settings(), mainTitle: 'Petition, Zorvan',
    })
    const pdf = await getDocument({ data: new Uint8Array(out[0]!.bytes) }).promise
    const outline = (await pdf.getOutline()) ?? []
    expect(outline.map((entry) => entry.title)).toEqual([
      'Petition, Zorvan', 'Annexure Q-1 Notice to Zorvan Quillfeather', 'अनुसूची क मिरेल तंडाकर का उत्तर',
    ])
  })

  // A part with no words of its own gets no bookmark rather than an invented title. The pages are still filed.
  it('writes no bookmark for a part that has neither a label nor a description', async () => {
    const out = await joinPdfs({
      parts: [await part('main', ['alphaone'], null), await part('a1', ['bravone'], '')],
      settings: settings(), mainTitle: 'Petition, Zorvan',
    })
    const pdf = await getDocument({ data: new Uint8Array(out[0]!.bytes) }).promise
    expect(((await pdf.getOutline()) ?? []).map((entry) => entry.title)).toEqual(['Petition, Zorvan'])
    expect(pdf.numPages).toBe(2)
  })
})

describe('the printed number on a page that is turned', () => {
  // Input: one annexure turned by a quarter, a half or three quarters, numbered in the bottom middle.
  // Expected: in the page as the reader sees it, the number reads upright, left to right, 22 points above the foot.
  // The present test asks this of a quarter turn only, and the other two are turned by a different formula each.
  it('keeps the number upright and in the foot margin at 0, 90, 180 and 270 degrees', async () => {
    for (const angle of [0, 90, 180, 270]) {
      const turned = await part('a1', ['bravone'], 'Annexure A-1')
      const doc = await PDFDocument.load(turned.bytes)
      doc.getPage(0).setRotation(degrees(angle))
      const source: JoinPart = { ...turned, bytes: await doc.save() }
      const out = await joinPdfs({ parts: [await part('main', ['alphaone'], null), source],
        settings: settings(), mainTitle: 'Petition' })
      const pdf = await getDocument({ data: new Uint8Array(out[0]!.bytes) }).promise
      const page = await pdf.getPage(2)
      const view = page.view as unknown as [number, number, number, number]
      const width = view[2] - view[0]
      const height = view[3] - view[1]
      const content = await page.getTextContent()
      const found = content.items.find((item) => 'str' in item && item.str === '2')
      expect(found, `no number on the page turned ${angle}`).toBeDefined()
      const [a, b, , , e, f] = (found as { transform: number[] }).transform as [number, number, number, number, number, number]
      // The page's own turn, applied to the point and the direction the number was drawn at.
      const seen = angle === 90 ? { x: f, y: width - e } : angle === 180 ? { x: width - e, y: height - f }
        : angle === 270 ? { x: height - f, y: e } : { x: e, y: f }
      const along = angle === 90 ? { x: b, y: -a } : angle === 180 ? { x: -a, y: -b }
        : angle === 270 ? { x: -b, y: a } : { x: a, y: b }
      expect(found, `the number on the page turned ${angle} lies outside it`)
        .toBeDefined()
      expect(seen.y, `the number on the page turned ${angle} is not in the foot margin`).toBeCloseTo(22, 0)
      expect(along.x, `the number on the page turned ${angle} is not upright`).toBeCloseTo(10, 0)
      expect(Math.abs(along.y), `the number on the page turned ${angle} is not level`).toBeLessThan(0.5)
      expect(seen.y).toBeGreaterThan(0)
      expect(seen.y).toBeLessThan(height)
      expect(seen.x).toBeGreaterThan(0)
      expect(seen.x).toBeLessThan(width)
    }
  })
})
