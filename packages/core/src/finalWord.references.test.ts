// Paragraph number findings: a wrong reference to this paper is named, a paragraph of a cited judgment or another
// named paper is not, and a sentence that leaves it open is named as a question. Every name and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWordFull, referenceIsQuestion } from './finalWord'

// Built from parts, so no line of this file looks like a real citation.
const cite = (number: number, year = 2031): string => [year, 'SCC', 'OnLine', 'All', number].join(' ')

const EN = ['1. The shop was sealed on 12.03.2030.', '2. The fee was Rs. 5,00,000/-.',
  `3. The rule stands in ${cite(9055)}.`, '4. The owner was not heard.'].join('\n')
const HI = ['१. दुकान १२.०३.२०३० को सील की गई।', '२. शुल्क रु. ५,००,०००/- दिया गया।',
  `३. नियम ${cite(9055)} में है।`, '४. मालिक की बात नहीं सुनी गई।'].join('\n')
const refs = (draft: string, line: string) => checkFinalWordFull(draft, draft.replace(/\n4\..*$|\n४\..*$/u, `\n${line}`))
  .findings.filter((one) => one.kind === 'reference').map((one) => one.words)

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

describe('paragraph numbers of cited judgments and other papers', () => {
  it('leaves alone 32 English sentences about another paper', () => {
    expect(EN_OTHER).toHaveLength(32)
    for (const line of EN_OTHER) expect(refs(EN, line), line).toEqual([])
  })
  it('leaves alone 32 Hindi sentences about another paper', () => {
    expect(HI_OTHER).toHaveLength(32)
    for (const line of HI_OTHER) expect(refs(HI, line), line).toEqual([])
  })
  it('still names 32 English wrong references to this paper', () => {
    expect(EN_OWN).toHaveLength(32)
    for (const line of EN_OWN) expect(refs(EN, line), line).not.toEqual([])
  })
  it('still names 32 Hindi wrong references to this paper', () => {
    expect(HI_OWN).toHaveLength(32)
    for (const line of HI_OWN) expect(refs(HI, line), line).not.toEqual([])
  })
  it('names an open reference, and asks about it rather than stating it', () => {
    const line = `4. The rule in ${cite(9001)} applies, as the facts of para 40 show.`
    expect(refs(EN, line)).toEqual(['para 40'])
    expect(referenceIsQuestion(line, 'para 40')).toBe(true)
    expect(referenceIsQuestion('4. See para 40 above.', 'para 40')).toBe(false)
  })
  it('names a missing paragraph after इस शपथपत्र and इस लिखित कथन', () => {
    expect(refs(HI, '४. पैरा 99 इस शपथपत्र में नहीं है।')).toEqual(['पैरा 99'])
    expect(refs(HI, '४. पैरा 99 इस लिखित कथन में नहीं है।')).toEqual(['पैरा 99'])
  })
  it('leaves alone a paragraph right after a law report citation, even beside aforesaid or ऊपर', () => {
    for (const line of [
      `4. In ${cite(9100)}, para 44 lays down the aforesaid rule.`,
      `4. In ${cite(9101)} as above, para 44 applies.`,
      `४. ${cite(9102)} में उपर्युक्त पैरा 44 लागू है।`,
      `४. ${cite(9103)} में ऊपर पैरा 44 लागू है।`,
    ]) {
      expect(refs(line.startsWith('४') ? HI : EN, line), line).toEqual([])
    }
  })
  it('leaves alone a paragraph right behind a citation with vide or per', () => {
    for (const line of [
      `4. The rule in ${cite(9055)} vide para 9 applies.`,
      `4. The rule in ${cite(9055)} per para 9 applies.`,
    ]) {
      expect(refs(EN, line), line).toEqual([])
      expect(referenceIsQuestion(line, 'para 9'), line).toBe(false)
    }
  })
  it('names a missing paragraph of the application or petition itself', () => {
    for (const line of [
      '4. In the application, para 99 is denied.',
      '4. As stated in the petition, para 99 is repeated.',
      '4. In the affidavit, para 99 is denied.',
      '4. In the reply, para 99 is denied.',
      '4. See para 99 of this affidavit.',
    ]) {
      expect(refs(EN, line), line).toEqual(['para 99'])
    }
    expect(refs(HI, '४. पैरा 99 इस कागज़ में नहीं है।')).toEqual(['पैरा 99'])
    for (const line of [
      '4. In the said application, para 99 is denied.',
      '4. In the said application dated 12.03.2030, para 99 is denied.',
      '4. I deny the facts in the respondent’s reply at para 99.',
      '4. The plea in the judgment at para 99 is denied.',
    ]) {
      expect(refs(EN, line), line).toEqual([])
    }
    expect(refs(HI, '४. पैरा 99 उनके शपथपत्र में नहीं है।')).toEqual([])
  })
  it('leaves alone a paragraph of another application or petition named by its kind', () => {
    for (const line of [
      '4. In the interim application, para 99 is denied.',
      '4. In the stay application, para 99 is denied.',
      '4. In the amendment petition, para 99 is denied.',
      '4. As stated in the execution application, para 99 is denied.',
    ]) {
      expect(refs(EN, line), line).toEqual([])
    }
  })
  it('leaves alone a paragraph of a notification, an application named by its date or the original application', () => {
    for (const line of [
      '4. In the notification, para 99 is denied.',
      '4. In the application dated 12.03.2030, para 99 is denied.',
      '4. In the original application, para 99 is denied.',
      `4. The facts in para 99 of ${cite(9055)} are denied.`,
    ]) {
      expect(refs(EN, line), line).toEqual([])
    }
  })
  it('still names a missing paragraph of this paper after another sentence names an order, or after a see before it', () => {
    expect(refs(HI, '४. पैरा 99 इस याचिका में नहीं है। आदेश में यह बात है।')).toEqual(['पैरा 99'])
    expect(refs(HI, '४. पैरा 99 इसी शपथपत्र में नहीं है।')).toEqual(['पैरा 99'])
    expect(refs(EN, `4. In ${cite(9055)} see para 99 above.`)).toEqual(['para 99'])
  })
  it('leaves the paragraph of an order named in Hindi when another sentence on the line names this paper', () => {
    for (const line of [
      '४. पैरा 99 आदेश में नहीं है। यह इस पत्र में स्पष्ट है।',
      '४. पैरा 99 आदेश में नहीं है, यह इस पत्र में स्पष्ट है।',
      '४. पैरा 99 शपथपत्र में नहीं है और इस कागज़ में भी नहीं है।',
    ]) {
      expect(refs(HI, line), line).toEqual([])
    }
  })
})