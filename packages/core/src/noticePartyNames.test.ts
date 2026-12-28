import { describe, expect, it } from 'vitest'
import { emptyMatter } from './matterOps'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { MatterBodyV1, Party } from './matter'
import { notesBeforeDownload } from './notesBeforeDownload'
import { nameIsMissingFrom } from './noticePartyNames'

const party = (id: string, role: Party['role'], order: number, name: string): Party =>
  ({ id, role, order, name, aliases: [], description: '' })

const notice = (body: string, parties: readonly Party[]): MatterBodyV1 => ({
  ...emptyMatter(),
  parties: [...parties],
  sections: { notice_body: { inForceRevisionId: 'r1', revisions: [{ id: 'r1', createdAt: '2026-12-28T10:00:00.000Z',
    source: 'advocate', paragraphs: [{ id: 'p1', text: body, factIds: [] }] }] } },
} as unknown as MatterBodyV1)

const unnamed = (matter: MatterBodyV1, document = 'notice_ni_138'): string[] =>
  notesBeforeDownload({ matter, document, template: null }).filter((note) => note.kind === 'party_unnamed')
    .map((note) => `${note.detail} ${note.place}`)

const sender = party('s', 'petitioner', 1, 'Zorvan Quillfeather')
const first = party('a', 'respondent', 2, 'M/s Brackenfold Traders Pvt. Ltd.')
const second = party('b', 'respondent', 3, 'Ottoline Varncliffe')

describe('a notice that never names a party', () => {
  it('says so for each party the text holds no word of', () => {
    const body = 'My client states that you, the drawer, issued a cheque which came back unpaid. Pay within 15 days.'
    expect(unnamed(notice(body, [sender, first, second]))).toEqual([
      'sender Party register, row 1', 'addressee Party register, row 2', 'addressee Party register, row 3'])
  })

  it('names only the one of two addressees who is left out', () => {
    const body = 'My client Shri Z. Quillfeather calls upon Brackenfold Traders to pay within 15 days.'
    expect(unnamed(notice(body, [sender, first, second]))).toEqual(['addressee Party register, row 3'])
  })

  it('reads the same texts when the file has its court layout', () => {
    const notes = notesBeforeDownload({ matter: notice('Pay within 15 days.', [sender]), document: 'notice_ni_138',
      template: structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1 })
    expect(notes.map((note) => note.kind)).toContain('party_unnamed')
  })

  it('is quiet on a paper that is not a notice, and on an empty notice', () => {
    expect(unnamed(notice('Pay within 15 days.', [sender]), 'petition')).toEqual([])
    expect(unnamed(notice('', [sender]))).toEqual([])
  })
})

describe('a name that is there in some other way', () => {
  it.each([
    ['Zorvan Quillfeather', 'Quillfeather, Zorvan'], ['Zorvan Quillfeather', 'Mr. Z. Quillfeather'],
    ['Zorvan Quillfeather', 'Shri Zorvan ji'], ['State Bank of India', 'S.B.I.'], ['State Bank of India', 'SBI'],
    ['Life Insurance Corporation of India', 'L.I.C.'], ['Lakshmi Narayan', 'Laxmi Narain'],
    ['K. Krishnamurthy', 'Krishnamoorthy'], ['Sheikh Salim', 'Mr. Shaikh'], ['Geeta Devi', 'Smt. Gita'],
    ['Meera', 'Mira'], ['Mohd. Yusuf', 'Mohammad'], ['Ramkumar', 'Ram Kumar'], ['Ram Kumar', 'Ramkumar'],
    ["M/s D'Souza Agencies", "Dsouza's firm"], ['Om Reddy', 'my client Om'], ['Vivek', 'Shri Vivek'],
    ['रमेश चन्द्र पाण्डेय', 'श्री पांडे जी'], ['मोहम्मद क़ुरैशी', 'श्री कुरैशी'], ['रामकुमार', 'राम कुमार'],
    // Written in the other script, or in a text that mixes scripts: nothing can be judged.
    ['Ramesh Sharma', 'रमेश शर्मा को सूचना'], ['रमेश शर्मा', 'Ramesh Sharma'],
    ['रमेश शर्मा', 'Ramesh को सूचना दी जाती है'], ['Ramesh Sharma', 'श्री रमेश to take notice'],
    // Short for a longer name, or the longer name of a short one.
    ['Kanpur Electricity Supply Company', 'KESCO'], ['उत्तर प्रदेश पावर कारपोरेशन लिमिटेड', 'यूपीपीसीएल को'],
    ['The Oriental Insurance Company Limited', 'OICL'], ['Suresh Rai', 'Advocate S. Ray'], ['Riya Roy', 'Ria Ray'],
    ['Vishwanath Tiwari', 'my client Vishvanath Tivari'], ['Awadhesh Kumar', 'Avadhesh Kr.'], ['Saraswati Devi', 'Sarasvati'],
    ['SBI', 'the Branch Manager, State Bank of India'], ['B.S.N.L.', 'Bharat Sanchar Nigam Limited'],
    ['Life Insurance Corporation of India', 'the Branch Manager, LIC, Hazratganj'],
    ['भारतीय स्टेट बैंक', 'शाखा प्रबंधक, एसबीआई'], ['भारतीय जीवन बीमा निगम', 'एलआईसी को'],
    // One word alone has too many spellings; a courtesy and the same first letter may be the person.
    ['Wasim', 'Vasim'], ['Krishna', 'Kishan'], ['खान', 'श्री खाँ'], ['गीता', 'गीताजी'],
    ['Anita Roy', 'Mrs. Ray'], ['Ram Das', 'Shri R. Dass'],
    // No telling word in the name at all.
    ['The Manager', 'you are called upon'],
  ])('%s written as %s', (name, text) => {
    expect(nameIsMissingFrom([name], /[\u0900-\u097f]/.test(text) ? text : `To ${text}: pay within fifteen days.`))
      .toBe(false)
  })

  it('still misses a name in Hindi of two telling words', () => {
    expect(nameIsMissingFrom(['रमेश पाण्डेय'], 'आप पंद्रह दिन के भीतर राशि अदा करें।')).toBe(true)
  })

  it.each([
    'Zorvan Quillfeather', 'M/s Brackenfold Traders', 'Ottoline Varncliffe', 'Harbinder Ahluwalia',
    'Gopinath Menon', 'Quorum Infraprojects Ltd.', 'Saroj Tiwari', 'Iqbal Ansari', 'Sharma & Sons', 'Tapan Bhowmick',
    'Ajit Narain Dubey', 'Tata Housing Enterprises Ltd', 'Prem Ashok Yadav', 'Yogesh Om Upadhyay', 'Mohan Chandra',
  ])('%s is missed by no chance word of a full cheque notice', (name) => {
    const body = 'Sir/Madam, under instructions from and on behalf of my client I serve upon you this notice. In '
      + 'discharge of a legally enforceable debt you issued a cheque which, on presentation through the bankers, was '
      + 'returned unpaid with the remarks "Funds Insufficient" as per the return memo. You are hereby called upon to '
      + 'pay the said amount of Rs. 2,50,000 (Rupees two lakh fifty thousand only) within fifteen days of the receipt '
      + 'of this notice, failing which my client shall be constrained to file a complaint before the competent court '
      + 'at your risk as to costs and consequences. A copy of this notice is retained in my office for record.'
    expect(nameIsMissingFrom([name], body)).toBe(true)
  })
})
