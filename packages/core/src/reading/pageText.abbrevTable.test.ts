// Old font Hindi is found and English legal pages are not. Words that are capitals, a capitals word with a small s,
// a word with inner dots or a slash, and a number with a unit say nothing either way. Invented lines only.
import { describe, expect, it } from 'vitest'
import { looksLikeLegacyHindi } from './pageText'

const ENGLISH_LINES: readonly string[] = [
  'Memo: M/s Sharma & Co. — Cr.P.C. s. 154; CPC O. 39',
  'Vendor: Sharma Pvt. Ltd. — Cr.P.C. CPC IPC AIR SCC',
  'Payment: Rs.10,000/- — Cr.P.C. CPC IPC AIR',
  'Reply: w.r.t. Cr.P.C. s. 154 and CPC O. 39 r. 1',
  'Sq.ft, 5km, 5kg, 5pm, Jr., v/s',
  'Officer: JMFC and CJM present',
  'Table: QTY — Cr.P.C. CPC IPC AIR SCC',
  "SHOs, MPs, MLAs, NGOs, PILs, SPs, CJMs, ASJs, OBCs, KVs, B.Com, S.No., IPC's",
  'Area of the hall: 1200 Sq.ft; load 5kg; distance 5km; time 5pm, Jr. and Sr. present',
  'Checklist: Cr.P.C. s. 154; CPC O. 39 r. 1; IPC s. 420; AIR SCC references noted',
  'Register: PWs 1-9 and DWs 1-3 marked as exhibits on 12.03.2019',
  'Diary: 04.07.2020 — CPC O. 39 — DWs 1-3 — copy to M/s Verma & Co.',
  'Vendor invoice: Sharma Traders Pvt. Ltd., 44 Sq.ft, 12kg, 3km, 2pm',
  'Officer: Inspector and SHO present with IO and PWs 1-4 today',
  'Table: Cr.P.C. CPC IPC AIR SCC; QTY; Rate; Total; Remark',
  'Reply: u/s 154 and u/s 161 with w.e.f. 01.04.2020 and i.e. later',
  'Memo: No. 45/2020; C.C. No. 12/2019; SLP(C) No. 30/2021; W.P.(C) No. 8/2022',
  'Index: A-1 PWs statements; A-2 DWs statements; A-3 FIRs copy; A-4 CPC extract',
  'Note: Cr.P.C. s. 161 statements of PWs 1-5 and DWs 1-2 are on record',
  'Bank: Rs.25,000/- paid by M/s Mehta Traders Pvt. Ltd. on 05.05.2021',
  'Rate list: 10kg, 12kg, 15kg, 20kg; 2km to 9km; 10am to 5pm',
  'Section 39 of CPC and Order 39 Rule 1 read with section 154 Cr.P.C.',
  'Bill: 3kg rice, 2kg sugar, 1kg salt, 5kg flour, total Rs.450/-',
  'Court fee Rs.500/- and process fee Rs.150/- paid in C.C. No. 45/2020',
  'Affidavit of the petitioner sworn and signed; counter-affidavit filed',
  'The applicant moved this court under Article 226 for a writ direction',
  'The respondent filed a reply; the matter is adjourned for arguments',
  'Order dated 02.01.2020: notice issued to the respondents; costs paid',
  'Memo: Jr. and Sr. counsel appeared; Sr. counsel made the submission',
  'Record: 12kg of files and 5kg of books kept in the record room',
  'Table: Rate in Rs./kg, QTY in kg, Weight in kg, Freight Rs.10/- per km',
  'M/s Sharma & Co. filed the reply on 12.03.2019 at 5pm',
  'Pvt. Ltd. company address: 5km from station, area 800 Sq.ft',
  'CJM, JMFC, CJM and JMFC: the cause list of officers today',
  'No. 45/2020, No. 112/2020, No. 88/2021: listed before the same court',
  'IPC s. 420, IPC s. 498A, CPC O. 39, Cr.P.C. s. 173: points for trial',
  'Memo: v/s, w.r.t., i.e., w.e.f., u/s, No., S.No., r., rr., ss., s.',
  'Vendor: M/s Gupta & Co. — 5pm — Rs.10,000/- — 10km — 5kg',
  'Certified: copies of the order given to both the parties today',
  'Pronounced in open court: the petition is dismissed with costs',
  'Written statement filed; the issues are framed; evidence to follow',
  'Objection taken: the plaint discloses no cause of action as pleaded',
  'Examination-in-chief closed; cross-examination deferred to next date',
  'Notice served on the defendant through the court; proof filed',
  'Bail application moved; surety papers and bond are on record',
  'Summons issued to the witnesses; charges framed; plea recorded',
  'Arguments heard on the interim application; order reserved',
  'The officer who investigated the offence filed the case diary',
  'Search warrant returned unexecuted; report of the officer on record',
  'Revenue records called for; the patwari produced the extract',
  'Original deed produced and exhibited; a certified copy is retained',
  'The memorandum of understanding records the terms of payment',
  'The notification under section 15 was published in the gazette',
  'The parties agreed to refer the dispute to an arbitrator',
  'The tribunal considered the claim and rejected it after hearing',
  'The decree holder filed an execution application with an affidavit',
  'The judgment debtor paid the decretal amount together with costs',
  'A certified copy of the judgment was applied for by the counsel',
  'The limitation period began on the date of the decree',
  'The application for condonation of delay was dismissed as barred',
]

const OLD_FONT_LINES: readonly string[] = [
  "Annexure P-1 v'kksd SHOs t;iqj dke t;iqj dk S.No. ektwnk jfookj",
  "Annexure P-2 iqfyl jkt flag IPC's U;k;ky; 12.03.2019 ls mRrj ;kfpdk 5pm v'kksd",
  'Annexure P-3 Hkkjr PWs 5pm dqekj M/s vfer eksgu Fkkuk fu.kZ; dke Cr.P.C. d`i;k d`i;k',
  'Annexure P-4 O. jke ;g fu;qDr vfer fu.kZ; ekax okil 5pm',
  "Annexure P-5 mDr ekeyk jkt U;k;ky; jfookj IPC's SHOs t;iqj AIR dk ektwnk",
  'Annexure P-6 dke d`i;k No. ;g 5kg LFkfxr IPC Cr.P.C. izdj.k jfookj esa t;iqj ektwnk',
  "Annexure P-7 fu.kZ; B.Com ekrk d`i;k fd;k tks U;k;ky; v'kksd IPC's",
  'Annexure P-8 ektwnk gSa ds gSa 5km tks mDr fu.kZ; fuLrkfjr PWs O.',
  "Annexure P-9 fu.kZ; dqekj rFkk M/s vkosnu PWs PWs vkosnu Fkkuk fouksn IPC's ij ekrk",
  "Annexure P-1 fd ;kfpdk t;iqj fu;qDr vfer SHOs O. ;g lqjs'k",
  "Annexure P-2 ;kfpdk 5kg IPC's gSa d`i;k okil fd Hkkjr 5kg fouksn fu;qDr",
  'Annexure P-3 vkosnu 5pm jke U;k;ky; Hkksiky SHOs IPC mRrj xokg ;g fd SCC jfookj',
  'Annexure P-4 ;kfpdk S.No. jkt vfer Hkksiky eksgu rFkk ekeyk 5kg',
  'Annexure P-5 xokg M/s izdj.k flag okil rFkk Hkksiky fuLrkfjr d`i;k Cr.P.C. AIR',
  "Annexure P-6 futh O. us ;g 5kg lqjs'k PWs fouksn okil mRrj S.No. v'kksd fd;k",
  "Annexure P-7 t;iqj fd;k vkjksih ekax PWs SHOs fd fd;k v'kksd",
  "Annexure P-8 dke B.Com IPC's S.No. tks fd;k fu.kZ; vkjksih jke U;k;ky; vkosnu",
  'Annexure P-9 eksgu iqfyl ;kfpdk fuLrkfjr M/s O. ekax CPC Fkkuk ektwnk fouksn No. gSa',
  "Annexure P-1 IPC's U;k;ky; fd;k AIR fu;qDr izdj.k LFkfxr fd fuLrkfjr",
  'Annexure P-2 eksgu U;k;ky; rFkk B.Com jfookj izdj.k 12.03.2019 Hkkjr 12.03.2019 fouksn eksgu',
  "Annexure P-3 gSa SHOs lqjs'k jkt okil Fkkuk IPC esa No. SHOs eksgu fu.kZ; vkosnu",
  'Annexure P-4 dk esa AIR vkjksih gSa U;k;ky; izdj.k ;g M/s',
  "Annexure P-5 ls us v'kksd 5pm S.No. ;kfpdk Hkkjr mRrj dqekj 5pm ;kfpdk",
  "Annexure P-6 lqjs'k No. vkosnu gSa izdj.k ls 12.03.2019 jke tks O. ;g mRrj 5km",
  'Annexure P-7 vkosnu xokg vkjksih LFkfxr fouksn futh U;k;ky; AIR CPC',
  'Annexure P-8 dk fouksn M/s rFkk PWs fu.kZ; vfer ekrk fouksn No. Hkksiky',
  "Annexure P-9 Hkksiky vkosnu iznhi S.No. mRrj futh fd AIR PWs vfer ektwnk S.No. vkjksih",
  'Annexure P-1 jkt jke fu;qDr O. vfer ;kfpdk esa izdj.k PWs',
  "Annexure P-2 rFkk ls No. iznhi CPC vfer PWs lqjs'k fu.kZ; ij d`i;k",
  "Annexure P-3 12.03.2019 CPC fd;k ektwnk v'kksd iznhi esa fuLrkfjr O. okil dk O. fu.kZ;",
  'Annexure P-4 mDr fu.kZ; 12.03.2019 xokg vfer 12.03.2019 flag U;k;ky; jke',
  "Annexure P-5 mRrj 5kg IPC's t;iqj v'kksd dke iqfyl fuLrkfjr tkap CPC us",
  "Annexure P-6 CPC Hkkjr jke ekeyk B.Com jke IPC's LFkfxr izdj.k DWs fuLrkfjr ;kfpdk ls",
  'Annexure P-7 izdj.k iqfyl PWs ekeyk ;g SCC dh t;iqj Hkkjr',
  'Annexure P-8 jfookj ;g t;iqj ekrk esa vfer jke 5kg S.No. tkap SCC',
  'Annexure P-9 okil okil d`i;k B.Com Hkksiky S.No. ekeyk Fkkuk Cr.P.C. ekax tkap gSa SHOs',
  'Annexure P-1 O. mRrj PWs rFkk mDr Hkkjr esa eksgu Hkkjr',
  "Annexure P-2 tkap ektwnk d`i;k 5km 5km v'kksd vfer ds M/s ekax fouksn",
  'Annexure P-3 v\'kksd S.No. fouksn O. LFkfxr LFkfxr xokg B.Com ektwnk AIR ekax fd;k tkap',
  'Annexure P-4 tkap jfookj tks vkjksih tkap dk Hkksiky S.No. No.',
]

describe('old font Hindi and English legal lines', () => {
  it('has a table of 60 English lines and 40 old font lines', () => {
    expect(ENGLISH_LINES.length).toBe(60)
    expect(OLD_FONT_LINES.length).toBe(40)
  })

  it('never takes any of the 60 English lines for old font Hindi', () => {
    for (const line of ENGLISH_LINES) expect(looksLikeLegacyHindi(line), line).toBe(false)
  })

  it('finds every one of the 40 old font lines', () => {
    for (const line of OLD_FONT_LINES) expect(looksLikeLegacyHindi(line), line).toBe(true)
  })

  it('finds the old font line with PWs and DWs between its other words', () => {
    expect(looksLikeLegacyHindi('jfookj le; jkt Fkkuk iqfyl PWs 1-9 DWs 1-3 12.03.2019')).toBe(true)
  })
})
