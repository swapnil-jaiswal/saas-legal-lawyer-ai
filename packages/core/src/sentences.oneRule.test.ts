import { describe, expect, it } from 'vitest'
import type { Basis, DocumentId, MatterBodyV1, Paragraph, SectionDraft, SectionId } from './matter'
import { notesBeforeDownload } from './notesBeforeDownload'
import type { DownloadNote } from './notesBeforeDownload'
import { propositionFor } from './checks'
import { extractQuotations } from './quotation'
import { selfCheckProposition } from './selfCheck'
import { splitSentences } from './sentences'

// One sentence-end rule for the proposition shown beside a citation, the self-check sentence, the quotation check
// and the notes read before the download. Every row is an invented text: a marker, the sentence it belongs to, and a
// short quotation that the quotation check keeps only when that sentence is the one the marker belongs to.

const para = (id: string, text: string, basis: Basis | null = null): Paragraph =>
  ({ id, text, factIds: [], basis })

const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft =>
  ({ sectionId, status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: '2099-01-01T00:00:00Z', paragraphs, instruction: null, model: null,
      promptVersion: null }] })

const party = (id: string, role: MatterBodyV1['parties'][number]['role'], order: number, name: string):
  MatterBodyV1['parties'][number] =>
  ({ id, role, order, name, aliases: [], description: '', address: 'Zq 1, Invented Lane, Invented Town' })

const DETAILS: NonNullable<MatterBodyV1['caseDetails']> = {
  court: 'Zq Invented Court', bench: 'Zq Invented Bench', caseNumber: 'Zq No. 7', advocateName: 'Zq Invented Advocate',
  advocateEnrolment: 'ENR-7-7', counselFor: 'Zq Invented Side', deponent: 'Zorvan Quillfeather',
  place: 'Zq Invented Town', date: '1 June 2026',
}

const completeSections = (): MatterBodyV1['sections'] => ({
  synopsis: section('synopsis', [para('sy-1', 'The made-up licence should be restored.')]),
  facts: section('facts', [para('f-1', 'The made-up authority acted as the papers of the case show.')]),
  grounds: section('grounds', [para('g-1', 'The said order is arbitrary and was passed without a hearing.')]),
  prayer: section('prayer', [para('pr-1', 'The made-up order may be quashed.')]),
  affidavit: section('affidavit', [para('a-1', 'I say that the facts above are true.', 'personal_knowledge')]),
  verification: section('verification', [para('v-1', 'I verify that the facts are true.', 'personal_knowledge')]),
})

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [party('p-1', 'petitioner', 1, 'Zorvan Quillfeather'), party('p-2', 'respondent', 2, 'Mirel Tandakar')],
  facts: [], chronology: [], annexures: [], interview: [], sections: completeSections(), questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [], caseDetails: { ...DETAILS }, ...over,
})

const notes = (m: MatterBodyV1, document: DocumentId = 'petition'): DownloadNote[] =>
  notesBeforeDownload({ matter: m, document, template: null, left: [] })

// The marker written n-th (from 0) in the text, as its start and end offsets.
const CITE = /\{\{\s*cite\s*:[A-Za-z0-9_-]+\s*#[A-Za-z0-9_-]+\s*\}\}/g
const markerAt = (text: string, n: number): { start: number; end: number } => {
  const hits = [...text.matchAll(CITE)]
  const hit = hits[n]
  if (hit === undefined || hit.index === undefined) throw new Error('no marker')
  return { start: hit.index, end: hit.index + hit[0].length }
}

interface Row {
  name: string
  text: string
  marker: number      // which marker of the text, from 0
  sentence: string    // the sentence the marker belongs to, markers taken out
  quoted: string      // a short quotation (one to seven words) that stands in one of the sentences of the text
}

const ROWS: Row[] = [
  { name: 'English short forms Mr. and Dr. before a marker after the stop',
    text: 'The writ was filed by Mr. Rovan against Dr. Selk for "fair hearing". {{cite:a1#s1}} The writ was heard.',
    marker: 0, sentence: 'The writ was filed by Mr. Rovan against Dr. Selk for "fair hearing".',
    quoted: '"fair hearing"' },
  { name: 'Ld. Counsel is a short form, so the sentence goes on',
    text: 'Ld. Counsel for the petitioner made a "fair hearing" plea. {{cite:a1#s1}} The court disagreed.',
    marker: 0, sentence: 'Ld. Counsel for the petitioner made a "fair hearing" plea.', quoted: '"fair hearing"' },
  { name: 'English initials A. K. do not end the sentence',
    text: 'A. K. Singh made a "fair hearing" plea in 2020. {{cite:a1#s1}} The court listed it.',
    marker: 0, sentence: 'A. K. Singh made a "fair hearing" plea in 2020.', quoted: '"fair hearing"' },
  { name: 'an ellipsis inside a sentence does not end it',
    text: 'The order was passed... that the notice was "fair hearing" short. {{cite:a1#s1}} Next.',
    marker: 0, sentence: 'The order was passed... that the notice was "fair hearing" short.', quoted: '"fair hearing"' },
  { name: 'a quotation closed before the marker, at the end of the text, is a sentence of its own',
    text: 'The writ was heard. The court said "the plea is bad." {{cite:a1#s1}}',
    marker: 0, sentence: 'The court said "the plea is bad."', quoted: '"the plea is bad."' },
  { name: 'words after a closed quotation and its marker carry the sentence on',
    text: 'The court said "the plea is bad." {{cite:a1#s1}} It was dismissed.',
    marker: 0, sentence: 'The court said "the plea is bad." It was dismissed.', quoted: '"the plea is bad."' },
  { name: 'a marker after the stop, with no closing mark, is one sentence with the words before it',
    text: 'The writ was dismissed on 3 March 2026 for "fair hearing" reasons. {{cite:a1#s1}} The fee is 1.5 lakh.',
    marker: 0, sentence: 'The writ was dismissed on 3 March 2026 for "fair hearing" reasons.', quoted: '"fair hearing"' },
  { name: 'two markers in a row: the first belongs to the sentence before them',
    text: 'The court held the "fair hearing" valid. {{cite:a1#s1}}{{cite:a1#s2}} The writ was dismissed.',
    marker: 0, sentence: 'The court held the "fair hearing" valid.', quoted: '"fair hearing"' },
  { name: 'two markers in a row: the second belongs to the same sentence',
    text: 'The court held the "fair hearing" valid. {{cite:a1#s1}}{{cite:a1#s2}} The writ was dismissed.',
    marker: 1, sentence: 'The court held the "fair hearing" valid.', quoted: '"fair hearing"' },
  { name: 'a marker after a line break belongs to the sentence after it',
    text: 'The notice was served by post for "fair hearing" ended.\n{{cite:a1#s1}} The court disagreed.',
    marker: 0, sentence: 'The court disagreed.', quoted: '"fair hearing"' },
  { name: 'etc. before a capital letter closes the sentence, so the marker stays with it',
    text: 'The fees, fines etc. {{cite:a1#s1}} Were "fair hearing" waived by the court.',
    marker: 0, sentence: 'The fees, fines etc.', quoted: '"fair hearing"' },
  { name: 'Hindi title and name: the danda ends the sentence after a short form',
    text: 'डॉ. अनिल ने "उचित सुनवाई" नहीं दी। {{cite:a1#s1}} अदालत ने सुनवाई की।',
    marker: 0, sentence: 'डॉ. अनिल ने "उचित सुनवाई" नहीं दी।', quoted: '"उचित सुनवाई"' },
  { name: 'Hindi single letter initial before a name does not end the sentence',
    text: 'के. क्विल ने "उचित सुनवाई" नहीं दी। {{cite:a1#s1}} अदालत ने सुनवाई की।',
    marker: 0, sentence: 'के. क्विल ने "उचित सुनवाई" नहीं दी।', quoted: '"उचित सुनवाई"' },
  { name: 'a marker right after a danda belongs to the sentence the danda ends',
    text: 'यह तर्क "उचित सुनवाई" पर है।{{cite:a1#s1}} अदालत ने सुनवाई की।',
    marker: 0, sentence: 'यह तर्क "उचित सुनवाई" पर है।', quoted: '"उचित सुनवाई"' },
  { name: 'a danda, an opening quote mark and a marker: the marker opens the next sentence, not the quoted one',
    text: 'The plea was heard। "alpha beta gamma" was said।"{{cite:a1#s1}} Next sentence here.',
    marker: 0, sentence: '" Next sentence here.', quoted: '"alpha beta gamma"' },
]

describe('one sentence-end rule: the marker, the proposition, the self-check and the quotation agree', () => {
  it.each(ROWS)('$name', (row) => {
    const { start, end } = markerAt(row.text, row.marker)
    expect(propositionFor(row.text, start)).toBe(row.sentence)
    // The self-check tidies repeated stops, so "passed..." reads "passed." there: the same sentence all the same.
    expect(selfCheckProposition(row.text, start, end).replace(/\.{2,}/g, '.'))
      .toBe(row.sentence.replace(/\.{2,}/g, '.'))
    // The quotation check keeps a short quotation only when its sentence is the one the marker belongs to.
    const kept = extractQuotations(row.text).some((quote) => quote.text === row.quoted)
    expect(kept).toBe(row.sentence.includes(row.quoted))
  })
})

// The notes read a paper sentence by sentence. "the said order" is identified when one sentence of the paper dates or
// numbers an order, so a short form that the notes cut in the wrong place would turn a sentence into two.
const NOTE_CASES: { text: string; identified: boolean }[] = [
  { text: 'The said order was passed by Ld. Counsel on 12 April 2021.', identified: true },
  { text: 'The order was passed by Sh. Rovan on 12 April 2021.', identified: true },
  { text: 'The order was passed by A. K. Singh on 12 April 2021.', identified: true },
  { text: 'The order was passed by Adv. Selk on 12 April 2021.', identified: true },
  { text: 'The order was passed by Ld. Counsel. Dated 12 April 2021 it stands.', identified: false },
]

describe('one sentence-end rule: the notes before the download cut a paper as splitSentences does', () => {
  it.each(NOTE_CASES)('reads "$text" the way splitSentences does', ({ text, identified }) => {
    const sentences = splitSentences(text)
    expect(sentences.some((sentence) => /order/.test(sentence) && /\d/.test(sentence))).toBe(identified)
    const paper = matter({ sections: { ...completeSections(), facts: section('facts', [para('f-1', text)]) } })
    const orderNotes = notes(paper).filter((note) => note.kind === 'reference_undefined' && note.detail === 'order')
    expect(orderNotes.length === 0).toBe(identified)
  })
})
