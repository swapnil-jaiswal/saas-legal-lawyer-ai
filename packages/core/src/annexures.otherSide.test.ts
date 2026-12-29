// A reply names the annexures of the paper it answers. Those are the other side's: they are not on this paper's list,
// and they take no number from it.
import { describe, expect, it } from 'vitest'
import { annexureLabelMaker, annexureReferences, checkAnnexures, numberAnnexures } from './annexures'
import { formatNumber } from './numbering'
import { COURT_TEMPLATE_DATA } from './templateData'
import type { CourtTemplateV1 } from './courtFormat'
import type { Annexure, MatterBodyV1 } from './matter'

const tpl = COURT_TEMPLATE_DATA[0] as CourtTemplateV1
const labelOf = annexureLabelMaker(tpl.annexures.labelPattern, formatNumber, tpl.annexures.style)

const matter = (docTypeId: string, text: string): MatterBodyV1 => ({ kind: 'matter', version: 1, entryMode: 'full_form',
  docTypeId, impugnedOrder: null, bareFacts: '', reliefSought: '', stay: { sought: false, interimRelief: '' }, parties: [],
  facts: [{ id: 'f1', text }], chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], sections: {} }) as unknown as MatterBodyV1

const named = (docTypeId: string, text: string): string[] => checkAnnexures(matter(docTypeId, text), tpl, formatNumber)
  .items.map((item) => item.label)
const nextOwn = (docTypeId: string, text: string): string => numberAnnexures(
  [{ id: 'a', label: '', description: 'A copy', attached: true } as Annexure],
  annexureReferences(matter(docTypeId, text), labelOf), labelOf).annexures[0]!.label

describe("the other side's annexures in a reply", () => {
  const theirs: readonly [string, string][] = [
    ['counter_affidavit', 'Annexure No. 5 to the writ petition is a matter of record.'],
    ['counter_affidavit', 'The order annexed as Annexure No. 5 of the said writ petition is admitted.'],
    ['counter_affidavit', 'Annexure No. 4 and 5 to the writ petition are denied.'],
    ['counter_affidavit', 'ANNEXURE-5 TO THE WRIT PETITION is denied.'],
    ['writ_rejoinder_affidavit', 'Annexure No. 5 to the counter affidavit is denied.'],
    ['replication', 'Annexure No. 5 to the written statement is denied.'],
    ['rejoinder', 'Annexure No. 5 to the replication is denied.'],
  ]
  it.each(theirs)('%s: "%s" is not this paper\'s', (type, text) => {
    expect(named(type, text)).toEqual([])
    expect(nextOwn(type, text)).toBe('Annexure No. 1')
  })

  const own: readonly [string, string][] = [
    ['counter_affidavit', 'A true copy is annexed as Annexure No. 5 to this counter affidavit.'],
    ['counter_affidavit', 'A true copy is annexed as Annexure No. 5.'],
    ['counter_affidavit', 'A copy is annexed as Annexure No. 5 to the counter affidavit.'],
    ['counter_affidavit', 'A true copy of the petition is annexed as Annexure No. 5.'],
    ['counter_affidavit', 'Annexure No. 5 to this writ petition is filed.'],
    ['counter_affidavit', 'Annexure No. 5 to the petitioner was never sent.'],
    ['counter_affidavit', 'Annexure No. 5, the petition, is filed.'],
    ['writ_rejoinder_affidavit', 'Annexure No. 5 to the writ petition is relied on again.'],
    ['replication', 'A copy is annexed as Annexure No. 5 to the plaint.'],
    ['counter_affidavit', 'इस रिट याचिका के Annexure No. 5 को देखें।'],
    ['counter_affidavit', 'रिट याचिका के उत्तर में Annexure No. 5 संलग्न है।'],
    // "प्रति" is a copy here, not the counter affidavit; and what stands "as Annexure No. 5" is filed with this paper.
    ['writ_rejoinder_affidavit', 'आदेश की सत्य प्रति शपथपत्र के Annexure No. 5 के रूप में संलग्न है।'],
    ['writ_rejoinder_affidavit', 'आदेश की छायाप्रति शपथ पत्र के Annexure No. 5 पर है।'],
    ['rejoinder', 'आदेश प्रत्युत्तर के Annexure No. 5 के रूप में संलग्न है।'],
    ['counter_affidavit', 'आदेश याचिका के Annexure No. 5 के रूप में संलग्न है।'],
    ['counter_affidavit', 'Annexure No. 5 to the petition for vacating the stay is filed.'],
    ['counter_affidavit', 'A copy is filed as Annexure No. 5 to the petition seeking vacation of the interim order.'],
    ['counter_affidavit', 'आदेश याचिका के Annexure No. 5 के रुप में संलग्न है।'],
    ['petition', 'A true copy is annexed as Annexure No. 5 to the writ petition.'],
  ]
  it.each(own)('%s: "%s" is still read', (type, text) => {
    expect(named(type, text)).toEqual(['Annexure No. 5'])
  })

  it('reads a whole list the same way', () => {
    expect(named('counter_affidavit', 'आदेश याचिका के Annexure No. 4 and 5 के रूप में संलग्न हैं।')).toContain('Annexure No. 4')
  })

  it('keeps an own number named beside the other side\'s', () => {
    expect(named('counter_affidavit', 'Annexure No. 7 to the writ petition is wrong; see Annexure No. 2.'))
      .toEqual(['Annexure No. 2'])
  })
})

describe("the other side's annexures in range wording with a dash", () => {
  const pTpl = structuredClone(tpl)
  pTpl.annexures = { ...pTpl.annexures, labelPattern: 'Annexure P-{n}', style: 'arabic' }
  const namedOn = (template: CourtTemplateV1, docTypeId: string, text: string): string[] =>
    checkAnnexures(matter(docTypeId, text), template, formatNumber).items.map((item) => item.label)
  it.each([
    'Annexure 4 to 6 of the written statement',
    'Annexure 4 - 6 of the written statement',
    'Annexure 4-6 of the written statement',
    'Annexure 4\u20136 of the written statement',
    'Annexure 4 -6 of the written statement',
    'Annexure 4- 6 of the written statement',
    'Annexure Nos. 4-6 of the written statement',
    'Annexure Nos. 4 \u2013 6 of the written statement',
  ])('gives no report: %j', (text) => {
    expect(named('petition', text)).toEqual([])
  })
  it.each([
    'Annexures P-4\u2013P-6 of the written statement',
    'Annexures P-4-P-6 of the written statement',
    'Annexure P-4-6 of the written statement',
    'Annexure P-4 of the written statement',
  ])('leaves this paper\'s list alone: %j', (text) => {
    expect(namedOn(pTpl, 'petition', text)).toEqual([])
  })
  it('keeps this paper\'s own annexure beside theirs', () => {
    expect(named('petition', 'Annexure 4-6 of the written statement is denied; see Annexure 2.'))
      .toEqual(['Annexure No. 2'])
  })
  it('reads Annexure 4-6 without the other paper as before', () => {
    expect(named('petition', 'See Annexure 4-6.')).toEqual(['Annexure No. 4', 'Annexure No. 5', 'Annexure No. 6'])
  })
  it('keeps a lettered label as one annexure and reads its range', () => {
    expect(namedOn(pTpl, 'petition', 'See Annexure P-4.')).toEqual(['Annexure P-4'])
    expect(namedOn(pTpl, 'petition', 'See Annexure P-4-6.')).toEqual(['Annexure P-4', 'Annexure P-5', 'Annexure P-6'])
  })
})
