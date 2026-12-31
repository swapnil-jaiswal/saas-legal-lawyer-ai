// The notice side words line says first which side the words petitioner and respondent mean where the material
// speaks of this matter, and last, as one plain ban, that the two sides of this notice never carry them.
import { describe, expect, it } from 'vitest';
import { isNoticeWordingLine, NOTICE_WORDING_LEADS, noticeSideWordAnswer, noticeSideWordsFor }
  from './noticeSideWords';
import { emptyMatter } from './matterOps';
import type { MatterBodyV1 } from './matter';

const wordsFor = (hindi: boolean, docTypeId: string) =>
  noticeSideWordsFor({ ...emptyMatter(), caseDetails: { advocateName: 'Invented Advocate' },
    draftLanguage: hindi ? 'hi' : 'en' } as unknown as MatterBodyV1, docTypeId);

describe('the notice side words line', () => {
  for (const docTypeId of ['notice_ni_138', 'notice_tpa_106']) {
    for (const hindi of [false, true]) {
      it(`says the meaning first and the ban last for ${docTypeId} in ${hindi ? 'Hindi' : 'English'}`, () => {
        const answer = noticeSideWordAnswer(wordsFor(hindi, docTypeId), docTypeId).answer;
        const meaningAt = answer.search(hindi ? /"याची" का अर्थ/u : /"petitioner" means/u);
        const banAt = answer.search(hindi ? /कभी न लिखें/u : /never write/u);
        expect(meaningAt).toBeGreaterThanOrEqual(0);
        expect(banAt).toBeGreaterThan(meaningAt);
        expect(answer).toContain('[[PARTY_n]]');
        expect(answer).toContain('"my client"'.replace('my client', hindi ? 'मेरे मुवक्किल' : 'my client'));
        // The words that stand there instead: the drawer on a 138 notice, the addressee on a 106 one.
        if (docTypeId === 'notice_ni_138') expect(answer).toContain(hindi ? '"चेक जारी करने वाला"' : '"the drawer"');
        else expect(answer).toContain(hindi ? '"प्राप्तकर्ता"' : '"the addressee"');
        expect(isNoticeWordingLine(answer)).toBe(true);
      });
    }
  }

  it('opens with the lead in both languages so no word of the line is hidden as a name', () => {
    expect(NOTICE_WORDING_LEADS.some((lead) => lead.startsWith('First, where the material speaks of this matter')))
      .toBe(true);
    expect(NOTICE_WORDING_LEADS.some((lead) => lead.startsWith('पहले, जहाँ सामग्री इस मामले की बात करती है')))
      .toBe(true);
  });

  it('speaks the Hindi ban as one plain sentence', () => {
    const answer = noticeSideWordAnswer(wordsFor(true, 'notice_ni_138'), 'notice_ni_138').answer;
    expect(answer).toContain('[[PARTY_n]] के साथ भी नहीं');
    expect(answer).not.toContain('रखने के पास भी नहीं');
  });
});
