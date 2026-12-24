// An ordinary corrected petition gives no finding beyond what changed. Every name, place and figure is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from './finalWord'

const paragraphs = [
  'The petitioner is a resident of Meerpur and carries on a small trade.',
  'The respondent is an officer of the municipal board of Meerpur.',
  'The petitioner refers to para 2 and para 4 of this petition.',
  'A notice was issued to the petitioner on 12.03.2030.',
  'The petitioner sent a reply on 15.03.2030.',
  'The reply was recieve at the office of the board.',
  'The board did not answer the reply for many days.',
  'The petitioner waited for an answer with patience.',
  'The shop of the petitioner was closed for two days.',
  'The closure caused a loss of Rs. 5,000 to the petitioner.',
  'The petitioner asked for a copy of the order.',
  'The board kept the papers in a seperate file.',
  'The petitioner met the officer on 18.03.2030.',
  'The officer asked the petitioner to wait.',
  'The petitioner wrote again on 20.03.2030.',
  'No answer came from the office of the board.',
  'The petitioner then sent a notice through his advocate.',
  'The notice was sent on teh next day.',
  'The respondent received the notice on 22.03.2030.',
  'The respondent did not reply to the notice.',
  'The petitioner has been without his trade since then.',
  'The record of the board was kept in the office.',
  'The petitioner seeks a copy of the record.',
  'The petitioner says that the closure was without fault.',
  'The facts stated in para 22 are repeated.',
  'The petitioner relies on the reply sent on 15.03.2030.',
  'The petitioner says that the loss is Rs. 5,000.',
  'The petitioner kept a record of the closure.',
  'The petitioner asked the board for the reasons.',
  'See paras 5 and 6 of this petition.',
  'The petitioner met the clerk of the board.',
  'The clerk told the petitioner to come again.',
  'The petitioner came again on 25.03.2030.',
  'The board was closed on that day.',
  'The petitioner then filed this petition.',
  'The petitioner says that the notice was not heard.',
  'The petitioner has no other remedy open to him.',
  'The petitioner prays for a direction to the board.',
  'The petitioner also asks for costs of the petition.',
  'The petitioner states that the facts are true.',
]

const numbered = (list: string[]): string => list.map((line, at) => `${at + 1}. ${line}`).join('\n')

const DRAFT = [
  'IN THE COURT OF THE DISTRICT JUDGE, MEERPUR',
  'WRIT PETITION NO. 7 OF 2030',
  'PETITIONER',
  'versus',
  'RESPONDENT',
  numbered(paragraphs),
  'PRAYER',
  'The petitioner prays that the order be set aside.',
  'VERIFICATION',
  'Verified at ____ on this ____ day of ____',
  'Deponent ______',
  'Petitioner ______',
  'Applicant: ______',
  'Signed by: ____',
  'Place: ____ and Date: ____',
  'Advocate for Respondent No. 1: ______',
].join('\n')

const fixed = paragraphs.map((line) => line
  .replace('recieve', 'receive').replace('seperate', 'separate').replace('teh', 'the'))
const inserted = [...fixed.slice(0, 21), 'A new paragraph records that the record was kept.', ...fixed.slice(21)]
const renumbered = inserted.map((line, at) => `${at + 1}. ${line.replace('para 22', 'para 23')}`)

const EDITED = [
  'IN THE COURT OF THE DISTRICT JUDGE, MEERPUR',
  'WRIT PETITION NO. 7 OF 2030',
  'PETITIONER',
  'versus',
  'RESPONDENT',
  renumbered.join('\n'),
  'PRAYER',
  'The petitioner prays that the order be set aside.',
  'VERIFICATION',
  'Verified at ____ on this ____ day of ____',
  'Deponent ______',
  'Petitioner ______',
  'Applicant: ______',
  'Signed by: ____',
  'Place: ____ and Date: ____',
  'Advocate for Respondent No. 1: ______',
].join('\n')

describe('an ordinary corrected petition', () => {
  it('gives no finding when typos are fixed and one paragraph inserted with references updated', () => {
    const report = checkFinalWord(DRAFT, EDITED)
    expect(report.referencesChecked).toBe(true)
    expect(report.unlike).toBe(false)
    expect(report.findings).toEqual([])
  })
})
