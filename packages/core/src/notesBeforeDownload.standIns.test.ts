// Template labels left between brackets in a drafted paragraph are noted; a quotation's own brackets are not.
import { describe, expect, it } from 'vitest'
import type { MatterBodyV1 } from './matter'
import { emptyMatter } from './matterOps'
import { notesBeforeDownload } from './notesBeforeDownload'

const noted = (text: string): boolean => notesBeforeDownload({ document: 'petition', template: null,
  matter: { ...emptyMatter(), sections: { facts: { sectionId: 'facts', status: 'approved', currentRev: 1,
    staleBecause: null, revisions: [{ rev: 1, createdAt: '2026-12-01T00:00:00Z', instruction: null, model: null,
      promptVersion: null, paragraphs: [{ id: 'p1', text, factIds: [], basis: 'records' }] }] } } } as unknown as MatterBodyV1,
}).some((note) => note.kind === 'blank_left')

describe('bracketed stand-ins', () => {
  it.each(['[number]', '[case number]', '[petitioner name]', "[father's name]", '[order date]', '[age]', '[TBD]',
    '[to be filled]', '[fill in]', '[specify the amount]', '[DD/MM/YYYY]', '[●●]', '[तारीख़]', '[आदेश की तारीख]',
    '[याचिकाकर्ता का नाम]', '[पिता का नाम]', '[संख्या]', '[धनराशि]', '[रिक्त]', '[रिक्त स्थान]', '[date]', '[name]',
  ])('notes %s', (blank) => { expect(noted(`The order bears ${blank} on it.`)).toBe(true) })

  it.each([
    'It was held that "[the] Court [below] erred".', 'The words "[sic]" and "[emphasis supplied]" stand in it.',
    'In [1973] 4 SCC 225 the point was settled.', 'The section reads "[***] shall apply".',
    'He relies on [Annexure P-1] and [para 4].', '"[The petitioner] shall pay the amount."',
    'The column of the memo was [blank].', '"[Age] limits apply" [at page 3].'.replace('[Age]', 'Age'),
    'A name was withheld: [name withheld].', 'The post is रिक्त since June.', 'पद (रिक्त) दिखाया गया है।',
    '"[उक्त आदेश] निरस्त किया जाता है।"', 'Under Order XXXIX [Rules 1 and 2].', 'The date of the order [2019] stands.',
    'The sum [in words] was stated.', 'The number [of days] is small.', 'He was asked to specify the sum.',
    'The amount [Rs. 500] was paid.', 'उसकी आयु और संख्या बताई गई।', 'Form [No. 4] was filed.',
  ])('is quiet on %s', (text) => { expect(noted(text)).toBe(false) })
})
