// One table of paragraph-reference sentences: every sentence from the other finalWord test files, and the new ones,
// with whether it warns and the kind of draft it stands in. Every name, case and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull } from './finalWord'

// Built from parts, so no line of this file looks like a real citation.
const cite = (number: number, year = 2031): string => [year, 'SCC', 'OnLine', 'All', number].join(' ')
const EN_BASE = ['1. The shop was sealed on 12.03.2030.', '2. The fee was Rs. 5,00,000/-.',
  `3. The rule stands in ${cite(9055)}.`, '4. The owner was not heard.']
const HI_BASE = ['१. दुकान १२.०३.२०३० को सील की गई।', '२. शुल्क रु. ५,००,०००/- दिया गया।',
  `३. नियम ${cite(9055)} में है।`, '४. मालिक की बात नहीं सुनी गई।']
const TITLE: Record<string, string> = {
  reply: 'REPLY', counter: 'COUNTER AFFIDAVIT', petition: 'WRIT PETITION', application: 'APPLICATION',
  rejoinder: 'REJOINDER',
}

interface Row {
  line: string
  warn: boolean
  kind?: string
  /** The sentence stands in the draft too (a changed number of another paper). */
  inDraft?: string
  /** The sentence is a new fifth paragraph, and `inDraft` is the fourth. */
  appended?: boolean
}

const EN_OTHER = [
  `4. In ${cite(9001)} the Court discussed para 44.`,
  `4. The Court in ${cite(9002)} discussed para 44.`,
  `4. See ${cite(9003)}, para 44.`,
  `4. See ${cite(9004)} at para 44.`,
  `4. ${cite(9005)}, paragraph 44 speaks of the rule.`,
  `4. The rule laid down in ${cite(9006)} governs para 44.`,
  `4. As observed in ${cite(9007)} at para 44, the plea fails.`,
  `4. As held in ${cite(9008)}, the facts in para 44 were proved.`,
  `4. The judgment in ${cite(9009)} holds at para 44 that the plea fails.`,
  `4. It was held in ${cite(9010)} that para 44 applies.`,
  '4. The statement in para 9 of the charge sheet is denied.',
  '4. The facts in para 7 of the charge-sheet are accepted.',
  '4. The averments in para 6 of the written statement are denied.',
  '4. The plea in para 5 of the counter affidavit is denied.',
  '4. The claim in para 8 of the plaint is admitted.',
  '4. The reason in para 3 of the impugned order is wrong.',
  '4. The finding in para 12 of the report is challenged.',
  '4. The term in para 4 of the lease deed is denied.',
  '4. The clause in para 2 of the sale agreement is admitted.',
  '4. The recital in para 11 of the award is challenged.',
  '4. The assertion in para 9 of the reply is denied.',
  '4. The fact in para 10 of the FIR is denied.',
  '4. The line in para 14 of the deposition is denied.',
  '4. The entry in para 13 of the record is denied.',
  '4. The sentence in para 15 of the notice is denied.',
  '4. The statement in para 16 of the complaint is denied.',
  '4. In the charge sheet, para 9 is denied.',
  '4. In the written statement, para 6 is denied.',
  '4. The counter affidavit at para 5 is denied.',
  '4. The impugned order in para 3 is challenged.',
  '4. Paragraph 12 of the report is challenged.',
  '4. Para 14 of the deposition is denied.',
]
const HI_OTHER = [
  `४. ${cite(9001)} में न्यायालय ने पैरा 44 पर विचार किया।`,
  `४. न्यायालय ने ${cite(9002)} में पैरा 44 पर विचार किया।`,
  `४. ${cite(9003)}, पैरा 44 देखें।`,
  `४. ${cite(9004)} के पैरा 44 देखें।`,
  `४. उच्चतम न्यायालय ने ${cite(9005)} में पैरा 44 पर कहा कि दावा अस्वीकार है।`,
  `४. ${cite(9006)} में यह माना गया कि पैरा 44 लागू है।`,
  '४. आरोप पत्र के पैरा 9 से इंकार है।',
  '४. आरोपपत्र के पैरा 7 से इंकार है।',
  '४. लिखित कथन के पैरा 6 से इंकार है।',
  '४. प्रतिप्रश्न के पैरा 5 से इंकार है।',
  '४. विवादित आदेश के पैरा 3 में यह बात नहीं है।',
  '४. निर्णय के पैरा 12 पर आधारित है।',
  '४. रिपोर्ट के पैरा 8 का खंडन है।',
  '४. शिकायत के पैरा 16 से इंकार है।',
  '४. प्राथमिकी के पैरा 10 से इंकार है।',
  '४. नोटिस के पैरा 15 का जवाब है।',
  '४. पंचाट के पैरा 11 को चुनौती है।',
  '४. वादपत्र के पैरा 8 को स्वीकारा गया है।',
  '४. शपथपत्र के पैरा 5 से इंकार है।',
  '४. प्रत्युत्तर के पैरा 9 से इंकार है।',
  '४. कथन के पैरा 14 से इंकार है।',
  '४. साक्ष्य के पैरा 13 को चुनौती है।',
  '४. गवाही के पैरा 14 से इंकार है।',
  '४. अनुबंध के पैरा 4 का खंडन है।',
  '४. दस्तावेज़ के पैरा 2 का खंडन है।',
  '४. पैरा 9 आरोप पत्र में नहीं है।',
  '४. पैरा 7 लिखित कथन में नहीं है।',
  '४. पैरा 6 शपथपत्र से इंकार है।',
  '४. पैरा 12 निर्णय में कहा गया है कि दावा अस्वीकार है।',
  '४. पैरा 8 रिपोर्ट का खंडन है।',
  '४. पैरा 16 शिकायत में नहीं है।',
  '४. पैरा 14 गवाही से इंकार है।',
]
const EN_OWN = [
  '4. See para 99 above.',
  '4. The facts stated in paragraph 99 are repeated.',
  `4. The rule in ${cite(9100)} applies, as the facts of paragraph 99 above show.`,
  '4. See paragraph 99 of this petition.',
  '4. See para 99 of the present writ petition.',
  '4. As stated in para 99 herein, the plea fails.',
  '4. The statement in para 99 is denied.',
  '4. The plea taken in paragraph 99 is false.',
  '4. The petitioner admits para 99 of the draft.',
  '4. See paras 98 and 99 above.',
  '4. See paragraphs 90, 91 and 99 above.',
  '4. See para 99 and para 98.',
  '4. As already stated in paragraph 77.',
  '4. The case in paragraph 76 is different.',
  '4. He admits the facts of para 75.',
  '4. The assertion in para 74 is false.',
  '4. The plea in para 73 is repeated.',
  '4. It is stated in para 72 that the shop was shut.',
  '4. The document at para 71 is denied.',
  '4. In para 70 the petitioner denied the claim.',
  '4. Para 69 of this petition speaks of the lease.',
  '4. The statement in para 68 above is denied.',
  `4. The rule in ${cite(9101)} applies to para 67 of this petition.`,
  '4. The court below accepted the statement in para 66.',
  '4. As the facts in para 65 show, the plea fails.',
  '4. The petitioner’s case in para 64 is denied.',
  '4. Refer to para 63 for the details.',
  '4. The annexure at para 62 is admitted.',
  '4. The averment in paragraph 61 is denied.',
  '4. The line in para 60 is repeated.',
  `4. The Court in ${cite(9102)} held that the plea fails, as stated in para 59 of this petition.`,
  '4. See para 58 above in this petition.',
]
const HI_OWN = [
  '४. ऊपर पैरा 99 देखें।',
  '४. इस याचिका के पैरा 99 में कहा गया है।',
  '४. पैरा 99 पर विचार किया गया है।',
  '४. मसौदे के पैरा 99 से इंकार है।',
  '४. याचिकाकर्ता ने पैरा 99 में यह स्वीकार किया।',
  '४. पैरा 98 और पैरा 99 देखें।',
  '४. पैरा 99 इस याचिका में नहीं है।',
  '४. इस दस्तावेज़ के पैरा 99 से इंकार है।',
  '४. वर्तमान याचिका के पैरा 99 में यह बात है।',
  '४. प्रस्तुत याचिका के पैरा 99 का खंडन है।',
  '४. इसी याचिका के पैरा 99 में कहा गया है।',
  '४. यह बात पैरा 97 में दोहराई गई है।',
  '४. पैरा 96 का तर्क अस्वीकार है।',
  '४. अभिकथन पैरा 95 में नहीं है।',
  '४. पैरा 94 में याचिकाकर्ता का तर्क है।',
  '४. पैरा 93 से इंकार किया गया है।',
  '४. पैरा 92 पर भरोसा किया गया है।',
  `४. ${cite(9100)} में दिए नियम के अनुसार पैरा 91 इस याचिका में सही है।`,
  '४. न्यायालय ने कहा कि पैरा 90 देखा जाए।',
  '४. पैरा 89 में लिखा है कि दुकान बंद थी।',
  '४. पैरा 88 का दावा झूठा है।',
  '४. पैरा 87 का हवाला दिया गया है।',
  '४. पैरा 86 का उल्लेख इस याचिका में है।',
  '४. पैरा 85 से आगे की बात पढ़ें।',
  '४. पैरा 84 और 83 देखें।',
  '४. पैरा 82 पर आपत्ति है।',
  '४. पैरा 81 का खंडन किया गया है।',
  '४. पैरा 80 में यह स्वीकारा गया है।',
  '४. पैरा 79 का अर्थ यही है।',
  '४. पैरा 78 का पाठ स्पष्ट है।',
  '४. पैरा 77 का हवाला काफी है।',
  '४. पैरा 76 में दिया तथ्य सही है।',
]
const WARN_EN_EXTRA = [
  '4. The petitioner challenges the order in para 99.',
  '4. The tenant relies on the notice at para 9.',
  '4. The facts are set out in para 9 of the application.',
  '4. In the application, para 99 is denied.',
  '4. As stated in the petition, para 99 is repeated.',
  '4. In the affidavit, para 99 is denied.',
  '4. In the reply, para 99 is denied.',
  '4. See para 99 of this affidavit.',
  '4. Order in para 99 is challenged.',
  '4. Notice at para 9 is denied.',
  '4. The order in para 99 is challenged.',
  '4. See the order in para 99.',
  '4. The notice at para 9 is denied.',
  '4. See paragraph 9 of this petition.',
  '4. See para 9 of the present writ petition.',
  '4. See paragraph 40 of this petition.',
  '4. See para 40 of the present writ petition.',
  `4. The rule in ${cite(9055)} applies, as the facts of paragraph 40 above show.`,
  '4. See para 2 and paras 3 to 8 above.',
  '4. See paragraphs 1, 2 and 7 above.',
  '4. See para no. 40 above.',
  '4. See paragraphs 2 & 40 above.',
  '4. See paragraphs 3–40 above.',
  '4. See paras 1 to 3 and 40 above.',
  '4. See para. 40 above.',
]
const SILENT_EN_EXTRA = [
  `4. See the judgment cited above, ${['(1994)', '3', 'SCC', '1'].join(' ')}, para 44.`,
  `4. The aforesaid ruling ${['AIR', '1990', 'SC', '10'].join(' ')} at para 44 applies.`,
  '4. Para 44 of Annexure P-2 is denied.',
  '4. The judgment cited above at para 44 applies.',
  '4. See the ruling cited above, para 44.',
  '4. The order referred to above, para 44 applies.',
  '4. The order mentioned above in para 44 is challenged.',
  '4. In Annexure P-2, para 44 is denied.',
  '4. Annexure P-2 para 44 is denied.',
  '4. In Annexure P-2 at para 44 the lease is denied.',
  '4. In the said application, para 99 is denied.',
  '4. In the said application dated 12.03.2030, para 99 is denied.',
  '4. I deny the facts in the respondent’s reply at para 99.',
  '4. The plea in the judgment at para 99 is denied.',
  '4. In the interim application, para 99 is denied.',
  '4. In the stay application, para 99 is denied.',
  '4. In the amendment petition, para 99 is denied.',
  '4. As stated in the execution application, para 99 is denied.',
]
const WARN_HI_EXTRA = [
  '४. पैरा 99 इस शपथपत्र में नहीं है।',
  '४. पैरा 99 इस लिखित कथन में नहीं है।',
  '४. पैरा 99 इस कागज़ में नहीं है।',
  '४. इस याचिका के पैरा 40 में कहा गया है।',
  '४. पैरा 2 और पैरा ८ देखें।',
  '४. प्रस्तर 9 देखें।',
  '४. पैरा 9 में वर्णित आदेश के विरुद्ध यह याचिका है।',
  '४. पैरा संख्या 40 देखें।',
]
const SILENT_HI_EXTRA = [
  '४. विवादित आदेश के पैरा 40 में कहा गया है।',
  '४. आरोप-पत्र के पैरा 44 से इंकार है।',
  '४. ऊपर उल्लिखित निर्णय में वर्णित पैरा 44 लागू है।',
  '४. पैरा 99 उनके शपथपत्र में नहीं है।',
  `४. ${cite(9102)} में उपर्युक्त पैरा 44 लागू है।`,
  `४. ${cite(9103)} में ऊपर पैरा 44 लागू है।`,
  '४. पैरा 99 आदेश में नहीं है। यह इस पत्र में स्पष्ट है।',
  '४. पैरा 99 आदेश में नहीं है, यह इस पत्र में स्पष्ट है।',
  '४. पैरा 99 शपथपत्र में नहीं है और इस कागज़ में भी नहीं है।',
]

const rows: Row[] = [
  ...EN_OTHER.map((line) => ({ line, warn: false })),
  ...HI_OTHER.map((line) => ({ line, warn: false })),
  ...EN_OWN.map((line) => ({ line, warn: true })),
  ...HI_OWN.map((line) => ({ line, warn: true })),
  ...WARN_EN_EXTRA.map((line) => ({ line, warn: true })),
  ...SILENT_EN_EXTRA.map((line) => ({ line, warn: false })),
  ...WARN_HI_EXTRA.map((line) => ({ line, warn: true })),
  ...SILENT_HI_EXTRA.map((line) => ({ line, warn: false })),
  // The paragraph of the application is the application's own in an unknown draft and another paper in a reply or counter.
  { line: '4. The contents of para 14 of the application are denied.', warn: true },
  { line: '4. The contents of para 14 of the application are denied.', warn: false, kind: 'reply' },
  { line: '4. The contents of para 14 of the application are denied.', warn: false, kind: 'counter' },
  { line: '4. The facts are set out in para 9 of the application.', warn: false, kind: 'reply' },
  { line: '4. The facts are set out in para 9 of the application.', warn: false, kind: 'counter' },
  // The new sentences of the guide.
  { line: '4. The impugned order mentioned in para 99 above.', warn: true },
  { line: '4. The order at para 12 records the findings.', warn: false },
  { line: '4. The petitioner relies on the complaint at para 99.', warn: false },
  { line: '4. The petitioner relies on the reply at para 99.', warn: false },
  // The writ petition paragraph inside another kind of draft.
  { line: '4. In the writ petition, para 44 is denied.', warn: false, kind: 'counter' },
  { line: '4. In the writ petition, para 44 is denied.', warn: true, kind: 'petition' },
  // A paper word attached right before the reference, in a draft of that kind.
  { line: '4. The facts stated in the petition at para 44 are denied.', warn: true, kind: 'petition' },
  { line: '4. The plea in the reply at para 99 is denied.', warn: true, kind: 'reply' },
  { line: '4. The claim in the application at para 14 is denied.', warn: true, kind: 'application' },
  // A counter affidavit draft is its own kind.
  { line: '4. In the counter affidavit, para 99 is denied.', warn: true, kind: 'counter' },
  { line: '4. The statement in para 9 of the counter affidavit is denied.', warn: true, kind: 'counter' },
  { line: '4. The counter affidavit at para 5 is denied.', warn: true, kind: 'counter' },
  // An order or notice that records or states something at the paragraph is another paper.
  { line: '4. The order at para 12 also records the findings.', warn: false },
  { line: '4. The notice at para 9 also states the demand.', warn: false },
  { line: '4. The order at para 12, which records the findings, is challenged.', warn: false },
  // A paper named after the reference, in a draft of that kind.
  { line: '4. The facts in para 9 of the reply are denied.', warn: true, kind: 'reply' },
  { line: '4. The facts in para 9 of the petition are denied.', warn: true, kind: 'petition' },
  { line: '4. The facts in para 9 of the rejoinder are denied.', warn: true, kind: 'rejoinder' },
  // A pointing phrase right beside the reference.
  { line: '4. The impugned order mentioned in para 99 as above.', warn: true },
  { line: '4. The impugned order mentioned in the above para 99.', warn: true },
  // A Hindi paper named before the reference inside a draft of that kind; an unknown draft keeps the earlier answer.
  { line: '४. जवाब के पैरा 99 में कहा गया है।', warn: true, kind: 'reply' },
  { line: '४. जवाब के पैरा 99 में कहा गया है।', warn: false },
  // A changed number of another paper.
  { line: '4. para 19 of the charge sheet is denied.', warn: true, inDraft: '4. Para 9 of the charge sheet is denied.' },
  { line: '5. As stated in para 9 of the charge sheet, he was there.', warn: false,
    inDraft: '4. Para 9 of the charge sheet is denied.', appended: true },
  { line: '4. विवादित आदेश के पैरा 40 में कहा गया है।', warn: false },
]

const draftOf = (row: Row, edited: boolean): string => {
  const hindi = /^[०-९]/.test(row.line)
  const base = [...(hindi ? HI_BASE : EN_BASE)]
  if (row.kind) base.unshift(TITLE[row.kind] as string)
  if (row.inDraft) base[base.length - 1] = row.inDraft
  if (row.appended && edited) base.push(row.line)
  else if (edited) base[base.length - 1] = row.line
  return base.join('\n')
}

const findingsOf = (row: Row): string[] => checkFinalWordFull(draftOf(row, false), draftOf(row, true))
  .findings.filter((one) => one.kind === 'reference').map((one) => one.words)

describe('paragraph references read by one rule', () => {
  it('warns or stays silent for every sentence in the table', () => {
    for (const row of rows) {
      const found = findingsOf(row)
      const label = `${row.kind ?? 'plain'} | ${row.line}`
      if (row.warn) expect(found.length > 0, label).toBe(true)
      else expect(found, label).toEqual([])
    }
  })
})
