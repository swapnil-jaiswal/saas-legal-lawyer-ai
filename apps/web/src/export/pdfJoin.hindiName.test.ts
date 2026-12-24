// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { joinPdfs } from './pdfJoin'

const nameFor = async (mainTitle: string): Promise<string> => {
  const doc = await PDFDocument.create()
  doc.addPage()
  const out = await joinPdfs({
    parts: [{ key: 'main', kind: 'main', label: null, pages: 1, bytes: await doc.save() }],
    settings: { kind: 'arzi-pdf-filing', version: 1, order: [], oneFile: true, onePerApplication: false,
      bookmarks: false, pageNumbers: false, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: false,
      checkPaper: false, sizeLimitMb: null },
    mainTitle,
  })
  return out[0]!.fileName
}

describe('the file name of a Hindi title', () => {
  it('keeps the Hindi words, vowel signs included', async () => {
    expect(await nameFor('जमानत याचिका')).toBe('जमानत-याचिका-filing.pdf')
  })

  it('leaves out characters a file name cannot hold, and joiners', async () => {
    expect(await nameFor('क्‍ष / "रिट": २?')).toBe('क्ष-रिट-२-filing.pdf')
  })
})
