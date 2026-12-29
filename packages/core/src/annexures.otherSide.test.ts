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
    ['counter_affidavit', 'Annexure No. 4 and 5 to the petition are denied.'],
    ['counter_affidavit', 'ANNEXURE-5 TO THE WRIT PETITION is denied.'],
    ['writ_rejoinder_affidavit', 'Annexure No. 5 to the counter affidavit is denied.'],
    ['replication', 'Annexure No. 5 to the written statement is denied.'],
    ['rejoinder', 'Annexure No. 5 to the replication is denied.'],
    ['counter_affidavit', 'रिट याचिका के Annexure No. 5 की अंतर्वस्तु अस्वीकार है।'],
    ['writ_rejoinder_affidavit', 'जवाबी शपथपत्र के Annexure No. 5 की अंतर्वस्तु अस्वीकार है।'],
    ['replication', 'लिखित कथन का Annexure No. 5 अस्वीकार है।'],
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
