// A page of English abbreviations, statutes, dates or annexures stays readable; old font Hindi still is not.
// Invented data only.
import { describe, expect, it } from 'vitest'
import { looksLikeLegacyHindi, pageStatus } from './pageText'

const ENGLISH_PAGES: readonly string[] = [
  'AIR; SCC; SLP(C); Cr.P.C.; i.e.; w.e.f.; u/s 34/149; Ors.; PWs; DWs; FIRs; SoS; NoC; MoU',
  'Abbreviations: Anr.; Ors.; SoS; NoC; MoU; DoPT; GoI; MoEF; DoT; PoA; kWh; LtCol; PWs; DWs; FIRs; Cr.P.C.; CPC; IPC; CrPC; NHAI; PSUs; LLPs',
  'Cite abbreviations used below: Cr.P.C.; CPC; SOPs; SoS; NoC; MoU; DoPT; GoI; PWs; DWs; FIRs; IO; SHO; CJM; ASJ; POs; AOs; TOs; PFs; Grs.',
  'Persons and officers: IO; SHO; CJM; ASJ; PO; AO; TO; PF; PWs; DWs; FIRs; SOs; HODs; JEs; AEs; DEOs; UDCs; LDCs',
  'Table: Cr.P.C. s. 154; Cr.P.C. s. 161; Cr.P.C. s. 173; Cr.P.C. s. 482; CPC O. 6 r. 17; CPC O. 39 r. 1; IPC s. 420; IPC s. 498A; PWs Act; DWs Rules; FIRs Rules',
  'Statutes relied on: Cr.P.C. — ss. 154, 161; CPC — O. 39; SoS Order — s. 9; NoC Act — s. 11; MoU Rules — r. 4; DoPT Order — s. 3; GoI Letter — s. 5; PWs Act — ss. 4, 6; DWs Rules — rr. 2, 5; FIRs Rules — rr. 3, 7; MoEF SOPs — s. 8',
  'Table of statutes and abbreviations: Cr.P.C. — ss. 154, 161, 173; CPC — O. 39 r. 1; SoS Order — s. 9; NoC Act — s. 11; MoU Rules — r. 4; DoPT Order — s. 3; GoI Letter — s. 5; PWs Act — ss. 4, 6; DWs Rules — rr. 2, 5; FIRs Rules — rr. 3, 7; MoEF SOPs — s. 8',
  'Table of Acts: PWs Act 4, 6; DWs Act 2, 5; FIRs Act 7; SoS Order 9; NoC Act 11; MoU Rules 4; DoPT Order 3; GoI Letter 5; MoEF SOPs 8; KF Act 2(k); LF Act 5(f); PF Rules 14; SK Act 4; FK Code 9; CK Rules 6; TK Act 8; DoT Order 7; PoA 1; kWh 5; LtCol 2',
  'Statutes and sections: PWs Act, 1998; DWs Act, 2000; FIRs Act, 2002; SoS Rules, 2004; NoC Act, 2006; MoU Rules, 2008; DoPT Orders; GoI Guidelines; MoEF SOPs',
  'Cause list: (2019) 3 INV 100 — Cr.P.C. s. 173 — 12.03.2019; (2020) 5 INV 210 — CPC O. 39 — 04.07.2020; (2021) 2 INV 55 — PWs 1-9 — 18.11.2021; (2022) 7 INV 301 — DWs 1-3 — 09.01.2022; (2023) 1 INV 12 — FIRs 12/2019 — 23.06.2023',
  'Dates with PWs and DWs: PWs 1-9 on 12.03.2019; DWs 1-3 on 04.07.2020; FIRs 12/2019 on 18.11.2021; PWs 10-14 on 09.01.2022; DWs 4-6 on 23.06.2023',
  'Diary: 12.03.2019 — FIRs 12/2019; 04.07.2020 — Cr.P.C. s. 161; 18.11.2021 — CPC O. 39; 09.01.2022 — PWs 1-9; 23.06.2023 — DWs 1-3; 11.08.2023 — SoS',
  'Hearing dates: 02.01.2020 — PWs; 03.02.2020 — DWs; 04.03.2020 — FIRs; 05.04.2020 — NoC; 06.05.2020 — MoU; 07.06.2020 — DoPT; 08.07.2020 — GoI; 09.08.2020 — MoEF',
  'List: (2018) 4 INV 77 — PWs 1-5; (2019) 6 INV 88 — DWs 1-2; (2020) 8 INV 99 — FIRs 3/2020; (2021) 2 INV 11 — Cr.P.C. s. 173; (2022) 9 INV 22 — CPC O. 39',
  'Index of annexures: P-1 Cr.P.C. s. 154; P-2 FIRs 12/2019; P-3 PWs statements; P-4 DWs statements; P-5 SoS order; P-6 NoC copy; P-7 MoU copy; P-8 DoPT order; P-9 GoI letter; P-10 MoEF note; P-11 DoT letter; P-12 PoA; P-13 kWh bill; P-14 LtCol certificate; P-15 CPC extract',
  'Annexures: P-1 Cr.P.C. s. 154 complaint; P-2 FIRs 12/2019; P-3 SoS; P-4 NoC; P-5 MoU; P-6 DoPT order; P-7 GoI letter; P-8 MoEF note; R-1 DWs reply; R-2 PWs list',
  'Index: A-1 PWs 1-9 statements; A-2 DWs 1-3 statements; A-3 FIRs 12/2019; A-4 Cr.P.C. s. 173 report; A-5 CPC O. 39 order; A-6 SoS; A-7 NoC; A-8 MoU; A-9 DoPT',
  'Case details: C.C. No. 45/2020; C.M.P. No. 112/2020; W.P.(C) No. 88/2021; SLP(C) No. 301/2022; I.A. No. 5/2022; O.A. No. 9/2023; T.A. No. 3/2023; PWs; DWs; FIRs; Cr.P.C.; SoS; NoC; MoU; DoPT; GoI; MoEF; DoT; PoA; kWh; LtCol; CPC; PSUs; LLPs',
  'Recording of evidence: PWs 1 to 9 examined; DWs 1 to 3 examined; Exs. P-1 to P-14 marked; Exs. D-1 to D-5 marked; MOs 1 to 4 produced; FIRs 12/2019 proved; Cr.P.C. s. 161 statements used; SoS; NoC; MoU; DoPT; GoI; MoEF; DoT; PoA; kWh; LtCol; CPC; PSUs; LLPs',
  'Officers: IO; SHO; CJM; ASJ; PO; AO; TO; PF; PWs; DWs; FIRs; SOs; HODs; JEs; AEs; DEOs; UDCs; LDCs; KWs; KFs; FIs; FKs; K.P. Act; P.F. Rules',
  'Abbrev: kWh; LtCol; PWs; DWs; FIRs; SoS; NoC; MoU; DoPT; GoI; MoEF; DoT; PoA; KF; PF; SK; FK; CK; TK; Grs.; Anr.; Ors.',
  'Note: PWs, DWs, FIRs, MOs, SoS, NoC, MoU, DoPT, GoI, MoEF, DoT, PoA, kWh, LtCol, Cr.P.C., CPC, PSUs, LLPs, TOs, POs, AOs, JEs, AEs — all marked',
  'Table of abbreviation: Anr. — Another; Ors. — Others; SoS — Secretary of State; NoC — No Objection; MoU — Memorandum; DoPT — Department; GoI — Government; MoEF — Ministry; DoT — Department; PoA — Power of Attorney; PWs — Prosecution Witnesses; DWs — Defence Witnesses; FIRs — First Information Reports',
  'Checklist: PWs (yes); DWs (yes); FIRs (yes); SoS (yes); NoC (yes); MoU (yes); DoPT (yes); GoI (yes); MoEF (yes); DoT (yes); PoA (yes); kWh (yes); LtCol (yes); Cr.P.C. (yes); CPC (yes); PSUs (yes); LLPs (yes)',
  'Sections: Cr.P.C. 154; Cr.P.C. 161; Cr.P.C. 173; Cr.P.C. 482; CPC 39; CPC 151; IPC 420; IPC 498A; SoS 4; NoC 5; MoU 6; DoPT 7; GoI 8; MoEF 9; DoT 10; PoA 11',
]

const OLD_FONT_PAGES: readonly string[] = [
  // The test files' own samples.
  'vkosnd us U;k;ky; esa vkosnu fd;k ¼vuqyXud&1½ rFkk ;g dgk fd',
  ';kfpdkdrkZ us bl U;k;ky; ds le{k fjV ;kfpdk izLrqr dh vkSj varfje jkgr dh ekax dhA',
  'vkosnd us U;k;ky; esa vkosnu fd;k rFkk ;g dgk fd vkns\'k xyr gS',
  'bl U;k;ky; esa nk;j fd;k x;k ;kph i= ds vk/kkj ij ;g vkns\'k ikfjr fd;k tkrk gSA',
  ';g ifj.kke gS rFkk ;g vkns\'k fd;k tkrk gS fd',
  ';g fd ;kph mDr irs dk LFkk;h fuokl gS vkSj Hkkjr dk ukxfjd gS',
  'foi{kh la[;k 1 }kjk fnukad 12-03-2024 dks vkns\'k ikfjr fd;k x;k',
  // More made the same way: short ones, and pages under an English heading.
  ';g vkns\'k fd;k tkrk gS fd',
  'vkns\'k fd;k tkrk gS fd foi{kh vkns\'k dh ikyuk djs',
  'fd;k x;k ;kph i= ds vk/kkj ij ;g vkns\'k',
  'BEFORE THIS COURT\n;kph i= ds vk/kkj ij ;g vkns\'k ikfjr fd;k tkrk gS',
  'IN THE MATTER OF\nbl U;k;ky; esa nk;j fd;k x;k ;kph i= ds vk/kkj ij ;g vkns\'k ikfjr fd;k tkrk gSA',
  'Hkkjr dk ukxfjd gS vkSj ;kph mDr irs dk LFkk;h fuokl gS',
  ';g fd ;kph mDr irs dk LFkk;h fuokl gS vkSj Hkkjr dk ukxfjd gS',
  'rFkk ;g vkns\'k fd;k tkrk gS fd foi{kh vkns\'k dh ikyuk djs',
  '¼vuqyXud&1½ ds lkFk ;g \'kiFk i= nk;j fd;k tkrk gS',
  'okn la[;k 12@2024 esa ;g vkns\'k ikfjr fd;k tkrk gS',
  'U;k;ky; }kjk tkjh fd;k x;k ;g vkns\'k ;kph dks fnukad 12-03-2024 dks ftrk;k x;k',
]

describe('English pages of abbreviations and lists stay readable', () => {
  it('does not take any of the 25 invented English pages for old font Hindi', () => {
    for (const page of ENGLISH_PAGES) expect(looksLikeLegacyHindi(page)).toBe(false)
  })

  it('marks every one of them read, never unreadable', () => {
    for (const page of ENGLISH_PAGES) expect(pageStatus(page)).toBe('read')
  })
})

describe('old font Hindi is still found', () => {
  it('finds every old font page, the short ones and those under an English heading', () => {
    for (const text of OLD_FONT_PAGES) expect(looksLikeLegacyHindi(text)).toBe(true)
  })

  it('keeps every one of them unreadable on a page', () => {
    for (const text of OLD_FONT_PAGES) expect(pageStatus(text)).toBe('unreadable')
  })
})
