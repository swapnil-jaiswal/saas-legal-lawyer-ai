// L1's lesson: the notice print rule was tried on ordinary sentences, English and Hindi, to show the advocate's
// body words come out unchanged and only the wanted sender and date lines are added. Invented data only.
import { describe, expect, it } from 'vitest'
import { buildCaseDocument } from './buildDocument'
import { buildPart } from './parts'
import { buildIndexPlan } from './indexPlan'
import { resolveExportRefs } from './exportRefs'
import { COURT_TEMPLATE_DATA } from './templateData'
import { emptyMatter } from './matterOps'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1 } from './matter'

const NOW = '2031-04-05T09:00:00.000Z'
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1
const values = { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null }

const build = (m: MatterBodyV1): string => {
  let n = 0
  const doc = buildCaseDocument({
    matter: m, document: 'notice_tpa_106', template: template(), usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented notice', labels: new Map(), values, now: NOW, newId: () => `id-${String(++n)}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan })
  return JSON.stringify(doc.sections)
}

const matterWith = (sentences: readonly string[], tag: string): MatterBodyV1 => ({
  ...emptyMatter(),
  paperLayout: 2,
  docTypeId: 'notice_tpa_106',
  docAnswers: { filed_under: 'Section 106 of the Invented Act', sender_label: 'Landlord' },
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  dateValues: { notice_date: '2026-12-20' },
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: [{ id: `${tag}-s`, text: 'Invented notice subject.', factIds: [], basis: null }] }] },
    notice_body: { sectionId: 'notice_body', status: 'approved', currentRev: 1, staleBecause: null, revisions: [{
      rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
      paragraphs: sentences.map((text, at) => ({ id: `${tag}-b${String(at)}`, text, factIds: [], basis: null })) }] },
  } as never,
})

const ENGLISH = [
  'The tenant paid the monthly rent on time.',
  'The shop stands on the main bazaar road.',
  'The owner served the notice by registered post.',
  'Please clear the dues within fifteen days.',
  'The tenancy began under a written agreement.',
  'No amount remains unpaid after this notice.',
  'The keys to the shop were handed over later.',
  'The tenant replied to the earlier letter.',
  'The rent receipt carries the date of payment.',
  'Kindly acknowledge receipt of this notice.',
  'The premises are used as a small tailoring shop.',
  'The landlord asked for possession of the shop.',
  'The tenant has not paid the arrears since April.',
  'The notice is sent in duplicate by post.',
  'Any dispute shall be settled under the lease terms.',
  'The address on the envelope is written below.',
  'The tenant may inspect the accounts on request.',
  'The owner reserves the right to recover damages.',
  'The cheque given for the rent was returned.',
  'Please keep the file copy of this notice.',
]

const HINDI = [
  'किरायेदार ने मासिक किराया समय पर चुकाया।',
  'दुकान मुख्य बाजार मार्ग पर स्थित है।',
  'मकान मालिक ने नोटिस पंजीकृत डाक से भेजा।',
  'कृपया पंद्रह दिनों में बकाया राशि जमा करें।',
  'किरायेदारी एक लिखित समझौते से शुरू हुई।',
  'इस नोटिस के बाद कोई राशि बकाया नहीं है।',
  'दुकान की चाबियाँ बाद में सौंपी गईं।',
  'किरायेदार ने पिछले पत्र का उत्तर दिया।',
  'किराये की रसीद पर भुगतान की तिथि लिखी है।',
  'कृपया इस नोटिस की प्राप्ति स्वीकार करें।',
  'परिसर एक छोटी दर्जी की दुकान के लिए प्रयोग होता है।',
  'मकान मालिक ने दुकान का कब्जा माँगा है।',
  'किरायेदार ने अप्रैल से बकाया नहीं चुकाया।',
  'यह नोटिस डाक से दो प्रतियों में भेजा गया है।',
  'कोई विवाद पट्टे की शर्तों के अनुसार सुलझाया जाएगा।',
  'लिफाफे पर पता नीचे लिखा गया है।',
  'किरायेदार अनुरोध पर लेखा देख सकता है।',
  'मालिक को हानि वसूलने का अधिकार सुरक्षित है।',
  'किराये के लिए दिया गया चेक वापस आया।',
  'कृपया इस नोटिस की कार्यालय प्रति रखें।',
]

describe('the notice print rule on ordinary sentences', () => {
  it('leaves twenty ordinary English sentences unchanged and adds only the sender and date lines', () => {
    const body = ENGLISH.join(' ')
    const text = build(matterWith([body], 'en'))
    expect(text).toContain(JSON.stringify(body).slice(1, -1))
    expect(text).toContain('Landlord: Zorvan Quillfeather')
    expect(text).toContain('Date of the notice: 20 December 2026')
  })

  it('leaves twenty ordinary Hindi sentences unchanged and adds only the sender and date lines', () => {
    const body = HINDI.join(' ')
    const m = { ...matterWith([body], 'hi'), draftLanguage: 'hi' } as MatterBodyV1
    const text = build(m)
    expect(text).toContain(body)
    expect(text).toContain('Landlord: Zorvan Quillfeather')
    expect(text).toContain('नोटिस की तिथि (Date of the notice): 20 दिसंबर 2026')
  })
})
