// The injunction application through the real builder and Word writer: the real ZIP is opened and word/document.xml
// is read for its title, its pre-filled provision line once, every section heading in order, prayer, affidavit and
// verification. Every name, court and sentence is invented.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from '@arzi/core/buildDocument'
import { buildIndexPlan } from '@arzi/core/indexPlan'
import { buildPart } from '@arzi/core/parts'
import { resolveExportRefs } from '@arzi/core/exportRefs'
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData'
import { INJUNCTION_FILED_UNDER_DEFAULT } from '@arzi/core/doctypes/applications'
import { emptyMatter } from '@arzi/core/matterOps'
import type { CourtTemplateV1 } from '@arzi/core/courtFormat'
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter'
import type { PartValues } from '@arzi/core/export'
import { buildDocxParts } from './docxXml'
import { writeDocx } from './docxPackage'
import { readZipEntry, writeZipStore } from './zip'

const NOW = '2031-04-05T09:00:00.000Z'
const ID = 'injunction_application'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const VALUES: PartValues = { advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099',
  place: 'Lucknow', date: '05-04-2031', caseNumber: 'Invented Suit No. 1 of 2031', deponent: 'Zorvan Quillfeather' }

const draft = (sectionId: SectionId, text: string): SectionDraft => ({ sectionId, status: 'approved',
  currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: 'records' }] }] })

const texts: readonly [string, string][] = [
  ['brief_facts', 'Invented brief facts of the suit.'],
  ['prima_facie_case', 'Invented prima facie case paragraph.'],
  ['balance_of_convenience', 'Invented balance of convenience paragraph.'],
  ['irreparable_injury', 'Invented irreparable injury paragraph.'],
  ['urgency_and_ex_parte_relief', 'Invented urgency and ex parte relief paragraph.'],
  ['injunction_prayer', 'Invented prayer for a temporary injunction.'],
  ['application_affidavit', 'Invented supporting affidavit paragraph.'],
]
const sections: Record<string, SectionDraft> = Object.fromEntries(texts.map(([key, text]) => [key, draft(key, text)]))

const matter = (): MatterBodyV1 => ({
  ...emptyMatter(), docTypeId: ID, sections,
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  caseDetails: { court: 'Invented Court', bench: 'Invented Bench', caseNumber: 'Invented Suit No. 1 of 2031',
    advocateName: 'Zorvan Quillfeather', advocateEnrolment: 'UP/0000/2099', counselFor: 'Applicant',
    deponent: 'Zorvan Quillfeather', place: 'Lucknow', date: '05-04-2031' },
  docAnswers: {
    court: 'In the Court of the Civil Judge (Senior Division), Lucknow',
    suit_number: 'Original Suit No. 17 of 2031',
  },
} as MatterBodyV1)

const labels = new Map(texts.map(([key]) => [`${key}-p1`, '1']))

const documentXml = async (templateOverride?: CourtTemplateV1): Promise<string> => {
  let n = 0
  const t = templateOverride ?? template()
  const doc = buildCaseDocument({
    matter: matter(), document: ID, template: t, usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Invented filing', labels, values: VALUES, now: NOW, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  const parts = buildDocxParts(doc, t)
  const bytes = writeDocx(parts, { zip: writeZipStore })
  const raw = await readZipEntry(bytes, 'word/document.xml', async () => null)
  expect(raw).not.toBeNull()
  return new TextDecoder().decode(raw as Uint8Array)
}

const plain = (xml: string): string => xml
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/\s+/g, ' ')

describe('the injunction application Word file', () => {
  it('carries its title, the pre-filled provision once, and every section heading in order', async () => {
    const xml = await documentXml()
    const text = plain(xml)
    expect(text).toContain('Application for temporary injunction')
    expect(xml.split(INJUNCTION_FILED_UNDER_DEFAULT).length - 1).toBe(1)
    expect(text).toContain(`UNDER ${INJUNCTION_FILED_UNDER_DEFAULT}`)
    const order = ['Application for temporary injunction', 'Brief facts', 'Prima facie case',
      'Balance of convenience', 'Irreparable injury', 'Urgency and ex parte relief', 'Prayer',
      'Affidavit in support', 'VERIFICATION']
    let from = -1
    for (const heading of order) {
      const at = text.indexOf(heading, from + 1)
      expect(at, `${heading} in order`).toBeGreaterThan(from)
      from = at
    }
  })

  it('carries the prayer, the affidavit paragraph and the verification clause', async () => {
    const text = plain(await documentXml())
    expect(text).toContain('Invented prayer for a temporary injunction.')
    expect(text).toContain('Invented supporting affidavit paragraph.')
    expect(text).toContain('I, the deponent above named, do hereby verify')
    expect(text).toContain('DEPONENT')
  })

  it('prints the typed court line, no High Court heading, the suit number and the parties with their roles', async () => {
    const t = template()
    t.causeTitle.courtLines = ['IN THE HIGH COURT OF DELHI AT NEW DELHI']
    t.causeTitle.caseNumberLine = 'Writ Petition No. {{case_number}}'
    const xml = await documentXml(t)
    const text = plain(xml)
    const court = 'In the Court of the Civil Judge (Senior Division), Lucknow'
    const suit = 'Original Suit No. 17 of 2031'
    expect(text).toContain(court)
    expect(text).toContain(suit)
    expect(text).not.toMatch(/HIGH COURT/i)
    expect(text).not.toContain('Writ Petition No.')
    expect(text.indexOf(court)).toBeLessThan(text.indexOf(suit))
    expect(text.indexOf(suit)).toBeLessThan(text.indexOf('Zorvan Quillfeather'))
    expect(text).toContain('Plaintiff')
    expect(text).toContain('Defendant')
    expect(xml.split(INJUNCTION_FILED_UNDER_DEFAULT).length - 1).toBe(1)
  })
})
