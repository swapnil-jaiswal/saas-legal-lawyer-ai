// The sample petition read as a senior writ lawyer would file it: the parties, the grounds, the sworn paragraphs,
// the annexures and the dates must say one thing everywhere, in English and in Hindi.
import { describe, expect, it } from 'vitest';
import { buildSampleBody } from './sampleCase';
import { exportGate } from './exportGate';
import { setParagraphBasis } from './paragraphEdit';
import { checkAnnexures } from './annexures';
import { formatNumber } from './numbering';
import { COURT_TEMPLATE_DATA } from './templateData';
import { buildCaseDocument } from './buildDocument';
import { buildPart } from './parts';
import { buildIndexPlan } from './indexPlan';
import { resolveExportRefs } from './exportRefs';
import { paragraphLabels } from './paragraphLabels';
import type { CourtTemplateV1 } from './courtFormat';
import type { CaseDocument, DocParagraph } from './document';
import type { MatterBodyV1 } from './matter';

const AT = '2031-03-01T10:00:00.000Z';
const template = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const LANGS = ['en', 'hi'] as const;

const allTexts = (body: MatterBodyV1): string[] => [
  ...Object.values(body.sections).flatMap((draft) => draft?.revisions[0]?.paragraphs.map((p) => p.text) ?? []),
  body.bareFacts, body.impugnedOrder?.text ?? '', body.reliefSought, body.stay.interimRelief,
  ...body.facts.map((f) => f.text), ...body.chronology.map((c) => c.event),
  ...body.annexures.map((a) => a.description),
];

const docOf = (body: MatterBodyV1): CaseDocument => {
  let n = 0;
  const labels = paragraphLabels(body, 'petition', template().numbering);
  return buildCaseDocument({
    matter: body, document: 'petition', template: template(), usedFallback: false, unconfirmed: [], paperSize: 'A4',
    title: 'Sample', labels,
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: AT, newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
};

const textsOf = (doc: CaseDocument, sectionId: string): string[] => {
  const section = doc.sections.find((s) => s.sectionId === sectionId);
  return (section?.blocks ?? [])
    .flatMap((b) => (b.kind === 'table' || b.kind === 'pageBreak' ? [] : [b as DocParagraph]))
    .map((p) => `${p.label ?? ''} ${p.runs.map((r) => r.text).join('')}`.trim());
};

describe('the sample petition a senior writ lawyer would file', () => {
  for (const lang of LANGS) {
    const body = buildSampleBody(lang, AT);
    const en = lang === 'en';
    const section = (key: string) => body.sections[key]!.revisions[0]!.paragraphs.map((p) => p.text);

    it(`names the State and the District Supply Officer as respondents 1 and 2 (${lang})`, () => {
      const respondents = body.parties.filter((p) => p.role === 'respondent').sort((a, b) => a.order - b.order);
      expect(respondents).toHaveLength(2);
      expect(respondents[0]!.name).toBe(en ? 'State of Zentara through the Principal Secretary, Food and Civil Supplies' : 'ज़ेंतारा राज्य, प्रधान सचिव, खाद्य एवं नागरिक आपूर्ति विभाग के माध्यम से');
      expect(respondents[1]!.name).toBe(en ? 'District Supply Officer, Zentapur' : 'जिला पूर्ति अधिकारी, ज़ेंतापुर');
      expect(body.parties.map((p) => p.name).join(' ')).not.toContain('Mirel');
      expect(body.parties.map((p) => p.name).join(' ')).not.toContain('मिरेल');
      expect(section('synopsis').join('\n')).toContain(en ? 'respondent no. 2' : 'विपक्षी संख्या 2');
      expect(section('synopsis').join('\n')).not.toContain(en ? 'respondent no. 1' : 'विपक्षी संख्या 1');
      expect(section('prayer').join('\n')).not.toContain(en ? 'respondent no. 1' : 'विपक्षी संख्या 1');
      // Mirel Tandakar is only the supply inspector in the facts, never a party or a respondent elsewhere.
      const outsideFacts = [...section('synopsis'), ...section('grounds'), ...section('prayer'), ...section('affidavit'), ...section('verification')].join('\n');
      expect(outsideFacts).not.toContain('Mirel');
      expect(outsideFacts).not.toContain('मिरेल');
      expect(body.facts[2]!.text).toContain(en ? 'Mirel Tandakar' : 'मिरेल टंडाकर');
    });

    it(`says the letter of 6 February only called for an explanation (${lang})`, () => {
      const grounds = section('grounds').join('\n');
      if (en) {
        expect(section('synopsis').join('\n')).toContain('without any show cause notice proposing cancellation and without any hearing');
        expect(section('synopsis').join('\n')).toContain('the letter of 6 February 2031 only called for an explanation');
        expect(grounds).toContain('without any show cause notice proposing cancellation and without any hearing');
        expect(grounds).toContain('the letter of 6 February 2031 only called for an explanation');
      } else {
        expect(section('synopsis').join('\n')).toContain('निरस्तीकरण प्रस्तावित करने वाला कारण बताओ नोटिस');
        expect(grounds).toContain('निरस्तीकरण प्रस्तावित करने वाला कारण बताओ नोटिस');
        expect(grounds).toContain('केवल स्पष्टीकरण माँगा गया था');
      }
    });

    it(`pleads the six grounds, Article 14 and the alternative-remedy answer (${lang})`, () => {
      const grounds = section('grounds');
      expect(grounds).toHaveLength(6);
      const joined = grounds.join('\n');
      for (const banned of en
        ? ['means of livelihood', 'disproportionate', 'non-speaking order', 'records no reason', 'has not been decided']
        : ['आजीविका', 'अनुपातहीन', 'कायम नहीं रखा जा सकता', 'निर्णय नहीं हुआ है']) {
        expect(joined).not.toContain(banned);
      }
      const fifth = grounds[4]!;
      expect(fifth).toContain(en ? 'does not refer to the reply of 8 February 2031 or give any reason for rejecting it' : 'दिनांक 8 फरवरी 2031 के उत्तर का कोई उल्लेख नहीं है');
      expect(fifth).toContain(en ? 'Article 14 of the Constitution of India' : 'अनुच्छेद 14');
      const last = grounds[5]!;
      expect(last).toContain(en ? 'breach of the principles of natural justice' : 'नैसर्गिक न्याय के सिद्धांतों के उल्लंघन');
      expect(last).toContain(en ? 'alternative remedy of appeal is no bar' : 'अपील का वैकल्पिक उपचार');
      // Article 14 stands in the synopsis and in exactly one ground.
      expect(section('synopsis').join('\n')).toContain(en ? 'Article 14 of the Constitution of India' : 'अनुच्छेद 14');
      expect(grounds.filter((g) => g.includes(en ? 'Article 14' : 'अनुच्छेद 14'))).toHaveLength(1);
    });

    it(`describes the entry error of 5 February 2031 in the reply (${lang})`, () => {
      expect(body.facts[4]!.text).toContain(en
        ? 'an entry error on 5 February 2031, when one delivery of wheat was entered twice in the stock register'
        : 'दिनांक 5 फरवरी 2031 की प्रविष्टि की त्रुटि');
    });

    it(`keeps the affidavit and the verification numbers true to the final text (${lang})`, () => {
      const doc = docOf(body);
      const numbered = (sectionId: string): string[] => textsOf(doc, sectionId).filter((t) => /^\d+\./.test(t));
      expect(numbered('facts').map((t) => t.match(/^(\d+)\./)?.[1])).toEqual(['1', '2', '3', '4', '5', '6', '7']);
      const affidavitTexts = numbered('affidavit');
      expect(affidavitTexts.map((t) => t.match(/^(\d+)\./)?.[1])).toEqual(['1', '2', '3', '4']);
      const verification = textsOf(doc, 'verification').find((t) => !/^(VERIFICATION|सत्यापन)$/.test(t))!;
      if (en) {
        expect(affidavitTexts[1]).toContain('paragraphs 1, 2 and 7 of the writ petition are true to my personal knowledge, those of paragraphs 3 to 6 of the writ petition are based on record, and the grounds are based on legal advice');
        expect(verification).toContain('paragraphs 1, 3 and 4 of this affidavit are true to my personal knowledge and paragraph 2 of this affidavit is based on record and legal advice');
      } else {
        expect(affidavitTexts[1]).toContain('प्रस्तर 1, 2 व 7');
        expect(verification).toContain('प्रस्तर 1, 3 व 4');
        expect(verification).toContain('प्रस्तर 2');
      }
      // Every paragraph number the affidavit names exists, and the two groups cover all seven facts and all four
      // affidavit paragraphs without leaving one out or counting one twice.
      const expand = (list: string): number[] => {
        const tokens = list.match(/\d+|to|से|,|and|व/gu) ?? [];
        const out: number[] = [];
        for (let i = 0; i < tokens.length; i += 1) {
          const token = tokens[i]!;
          if (!/^\d+$/.test(token)) continue;
          const sep = tokens[i + 1];
          const next = tokens[i + 2];
          if ((sep === 'to' || sep === 'से') && next !== undefined && /^\d+$/.test(next)) {
            for (let n = Number(token); n <= Number(next); n += 1) out.push(n);
            i += 2;
          } else out.push(Number(token));
        }
        return [...new Set(out)].sort((a, b) => a - b);
      };
      const named = (text: string): number[] => [...new Set([...text.matchAll(/(?:paragraphs?|प्रस्तर)\s+([0-9]+(?:\s*(?:,|\band\b|\bto\b|व|से)\s*[0-9]+)*)/gu)]
        .flatMap((m) => expand(m[1]!)))].sort((a, b) => a - b);
      const petitionNamed = named(affidavitTexts[1]!);
      expect(petitionNamed).toEqual([1, 2, 3, 4, 5, 6, 7]);
      const affidavitNamed = named(verification);
      expect(affidavitNamed).toEqual([1, 2, 3, 4]);
    });

    it(`keeps three annexures and names each where it is relied on (${lang})`, () => {
      expect(body.annexures.map((a) => a.label)).toEqual(['Annexure No. 1', 'Annexure No. 2', 'Annexure No. 3']);
      expect(body.annexures.every((a) => a.attached)).toBe(true);
      expect(body.facts[3]!.text).toContain(en ? 'Annexure No. 2' : 'अनुलग्नक 2');
      expect(body.facts[4]!.text).toContain(en ? 'Annexure No. 3' : 'अनुलग्नक 3');
      expect(body.facts[5]!.text).toContain(en ? 'Annexure No. 1' : 'अनुलग्नक 1');
      const report = checkAnnexures(body, template(), formatNumber);
      expect(report.complete).toBe(true);
      expect(report.items.every((i) => i.status === 'attached')).toBe(true);
    });

    it(`asks for the stay in its own field, with one short ground and matching prayers (${lang})`, () => {
      expect(body.stay.sought).toBe(true);
      expect(body.stay.interimRelief).toBe(en ? 'stay of the operation of the order dated 14 February 2031' : 'दिनांक 14 फरवरी 2031 के आदेश के संचालन पर रोक');
      const grounds = section('grounds');
      const stayGrounds = grounds.filter((g) => g.includes(en ? 'stayed during the pendency of this writ petition' : 'रोक लगाई जानी चाहिए'));
      expect(stayGrounds).toHaveLength(1);
      const prayer = section('prayer');
      expect(prayer).toHaveLength(3);
      expect(prayer[2]).toContain(en ? 'staying the operation of the order dated 14 February 2031 during the pendency of this writ petition' : 'क्रियान्वयन एवं प्रभाव स्थगित रखा जाए');
      expect(prayer[2]).toContain(en ? 'allow the writ petition with costs' : 'लागत सहित स्वीकार');
    });

    it(`gives the fact f7 for 18 and 24 February, cited by paragraph 7 and row c6 (${lang})`, () => {
      expect(body.facts).toHaveLength(7);
      const f7 = body.facts.find((f) => f.id === 'f7');
      expect(f7).toBeDefined();
      expect(f7!.text).toContain(lang === 'en' ? '18 February 2031' : '18 फरवरी 2031');
      expect(f7!.text).toContain(lang === 'en' ? '24 February 2031' : '24 फरवरी 2031');
      expect(body.facts[6]!.text).toBe(f7!.text);
      expect(body.sections.facts!.revisions[0]!.paragraphs[6]!.factIds).toEqual(['f7']);
      expect(body.chronology.find((c) => c.id === 'c6')!.factIds).toEqual(['f7']);
      expect(body.chronology.find((c) => c.id === 'c6')!.event).toContain(lang === 'en' ? '24 February 2031' : '24 फरवरी 2031');
    });

    it(`leaves the case number blank as the court's papers have it (${lang})`, () => {
      const number = body.caseDetails?.caseNumber ?? '';
      expect(number).toMatch(en ? /Writ - C No\. ____ of 2031 \(Under Article 226 of the Constitution of India\)/ : /रिट - सी संख्या ____ वर्ष 2031/);
      expect(number).not.toMatch(/ZP\/226|\d+\s*of\s*2031/);
    });

    it(`says in the affidavit that this is the first writ petition and that none is pending (${lang})`, () => {
      const affidavit = section('affidavit').join('\n');
      expect(affidavit).toContain(en ? 'first writ petition' : 'पहली रिट याचिका');
      expect(affidavit).toContain(en ? 'no appeal, revision or other proceeding is pending' : 'कोई अपील, पुनरीक्षण या अन्य कार्यवाही लंबित नहीं है');
    });

    it(`passes the real gate after the one step left to the advocate (${lang})`, () => {
      const gateOf = (m: MatterBodyV1) => exportGate({
        matter: m, template: template(), unconfirmed: [], citationGate: { allowed: true, blocking: [], unlisted: 0 },
        annexures: checkAnnexures(m, template(), formatNumber), importPending: false, defects: [], documentId: 'petition',
      });
      const before = gateOf(body);
      expect(before.blockedBy).toEqual(['sworn_basis']);
      expect(before.items.find((i) => i.id === 'sworn_basis')?.detail).toEqual(['Verification']);
      const after = gateOf(setParagraphBasis(body, 'verification', null, 'personal_knowledge'));
      expect(after.canExport).toBe(true);
      expect(after.blockedBy).toEqual([]);
      expect(after.items.filter((i) => i.status !== 'pass')).toEqual([]);
    });
  }

  it('never says the shop runs now: it closed on 18 February 2031, ahead of the petition dated 1 March 2031', () => {
    for (const lang of LANGS) {
      const text = allTexts(buildSampleBody(lang, AT)).join('\n');
      if (lang === 'en') {
        for (const banned of ['runs the said shop', 'runs fair price shop', 'has since run', 'has run fair price', 'is running']) {
          expect(text, banned).not.toContain(banned);
        }
        expect(text).toContain('ran the said shop until 18 February 2031');
        expect(text).toContain('ran fair price shop No. 12');
      } else {
        for (const banned of ['दुकान चलाता है', 'दुकान चलाती है', 'चलाता रहता']) {
          expect(text, banned).not.toContain(banned);
        }
        expect(text).toContain('18 फरवरी 2031 तक');
        expect(text).toContain('चलाता रहा');
      }
    }
  });

  it('names one end of running, 18 February 2031, in the synopsis, fact 1 and affidavit paragraph 1', () => {
    for (const lang of LANGS) {
      const body = buildSampleBody(lang, AT);
      const en = lang === 'en';
      const synopsis = body.sections.synopsis!.revisions[0]!.paragraphs[0]!.text;
      const fact = body.facts[0]!.text;
      const affidavit = body.sections.affidavit!.revisions[0]!.paragraphs[0]!.text;
      const endOf = (text: string): string | null => {
        if (en) {
          const m = text.match(/(?:until|till|up to|through)[^.]*?(\d{1,2})(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+2031/i);
          return m ? `${m[1]} ${m[2]} 2031` : null;
        }
        const m = text.match(/(\d{1,2})\s+(जनवरी|फरवरी|मार्च)\s+2031\s+तक/);
        return m ? `${m[1]} ${m[2]} 2031` : null;
      };
      const expected = en ? '18 February 2031' : '18 फरवरी 2031';
      expect([endOf(synopsis), endOf(fact), endOf(affidavit)]).toEqual([expected, expected, expected]);
      // The synopsis says how the running ended: he received the order of cancellation on that day.
      if (en) expect(synopsis).toContain('received the order of cancellation on 18 February 2031');
      else expect(synopsis).toContain('18 फरवरी 2031');
    }
  });

  it('says the same in Hindi as in English, in the words both lawyers ask for', () => {
    const hi = allTexts(buildSampleBody('hi', AT)).join('\n');
    for (const word of ['याची', 'विपक्षी', 'शपथी', 'प्रस्तर', 'निरस्त', 'प्रत्यावेदन', 'स्पष्टीकरण', 'अनुतोष', 'कथित', 'नैसर्गिक न्याय', 'जिला पूर्ति अधिकारी', 'पूर्ति निरीक्षक']) {
      expect(hi, word).toContain(word);
    }
    for (const banned of ['याचिकाकर्ता', 'प्रत्यर्थी', 'शपथकर्ता', 'अनुच्छेद 1 से', 'रद्द', 'अभिवेदन', 'अभिकथित', 'राहत', 'न्याय के मूल सिद्धांतों', 'आपूर्ति अधिकारी', 'आपूर्ति निरीक्षक', 'व्याख्या', 'क्योंकि']) {
      expect(hi, banned).not.toContain(banned);
    }
    const body = buildSampleBody('hi', AT);
    for (const key of ['grounds', 'affidavit'] as const) {
      for (const p of body.sections[key]!.revisions[0]!.paragraphs) expect(p.text.startsWith('यह कि '), key).toBe(true);
    }
  });

  it('uses the fuller wording of a filed writ petition, as a senior lawyer drafts it, in both languages', () => {
    for (const lang of LANGS) {
      const body = buildSampleBody(lang, AT);
      const en = lang === 'en';
      const section = (key: string) => body.sections[key]!.revisions[0]!.paragraphs.map((p) => p.text);
      expect(section('synopsis')[0]).toContain(en ? 'issued from the Office of the respondent District Supply Officer, Zentapur' : 'विपक्षी संख्या 2 द्वारा ');
      expect(section('synopsis')[1]).toContain(en ? 'the letter of 6 February 2031 only called for an explanation' : 'केवल स्पष्टीकरण माँगा गया था');
      expect(section('grounds')[0]).toContain(en ? 'visits the licensee with serious civil consequences' : 'गंभीर नागरिक परिणाम');
      expect(section('grounds')[0]).toContain(en ? 'liable to be set aside' : 'निरस्त किए जाने योग्य');
      expect(section('grounds')[5]).toContain(en ? 'No appeal has been filed.' : 'कोई अपील दाखिल नहीं की गई है।');
      expect(section('prayer')[0]).toContain(en ? 'It is therefore most respectfully prayed that this Hon\'ble Court may be pleased to issue a writ, order or direction in the nature of certiorari' : 'सादर प्रार्थना है');
      expect(section('affidavit')[0]).toContain(en ? 'competent to swear this affidavit' : 'शपथपत्र देने के लिए सक्षम');
      expect(section('affidavit')[2]).toContain(en ? 'a true copy of the order served on' : 'सही प्रति है जो शपथी को तामील हुआ');
    }
  });

  it('has no number, date or paragraph reference contradicting another', () => {
    for (const lang of LANGS) {
      const body = buildSampleBody(lang, AT);
      const text = allTexts(body).join('\n');
      const dates = [...text.matchAll(/\b(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) 2031\b/g)].map((m) => `${m[1]} ${m[2]}`);
      const allowed = new Set(['12 January', '2 February', '5 February', '6 February', '8 February', '10 February', '14 February', '18 February', '24 February', '1 March']);
      expect(dates.filter((d) => !allowed.has(d))).toEqual([]);
      // The licence and order numbers never drift from the ones the facts and chronology give.
      const licences = [...text.matchAll(/FP\/ZP\/14\/2031/g)].length;
      const orders = [...text.matchAll(/ZP\/FP\/07\/2031/g)].length;
      expect(licences).toBeGreaterThan(0);
      expect(orders).toBeGreaterThan(0);
      expect(text).not.toMatch(/FP\/ZP\/14\/2032|ZP\/FP\/07\/2032|ZP\/FP\/08\/2031/);
      // Paragraph 7 alone speaks of 24 February 2031 and cites f7. Of the day the shop closed, 18 February 2031,
      // only paragraph 7 (the closure and the representation, f7) and paragraph 1 (the licence, f1) speak.
      const facts = body.sections.facts!.revisions[0]!.paragraphs;
      facts.forEach((p, at) => {
        if (p.text.includes(lang === 'en' ? '24 February 2031' : '24 फरवरी 2031')) {
          expect(at + 1).toBe(7);
          expect(p.factIds).toEqual(['f7']);
        }
        if (p.text.includes(lang === 'en' ? '18 February 2031' : '18 फरवरी 2031')) {
          expect([1, 7]).toContain(at + 1);
          expect(p.factIds).toEqual([at === 0 ? 'f1' : 'f7']);
        }
      });
    }
  });
});
