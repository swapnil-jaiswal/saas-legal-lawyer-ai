// Papers whose cause title names their sides differently from Petitioner and Respondent carry one fixed answer row
// that says which register role stands under which printed word. The request keeps the register role values and the
// notice's own row stays as it was.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { buildDocRequest } from './useDrafting';
import { buildOutgoing } from '../drafting/outgoing';
import { withRequestHidden } from '../drafting/docAnswerNames';

const AT = '2026-12-13T10:00:00.000Z';
const QUESTION = 'How this paper names the two sides';

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The cheque was issued against an invented debt.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], paperLayout: 2, ...over,
});

const draft = (sectionId: string, revs: number): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: revs, staleBecause: null,
  revisions: Array.from({ length: revs }, (_, at) => ({ rev: at + 1, createdAt: AT,
    paragraphs: [{ id: `p${String(at + 1)}`, text: 'Invented paragraph text.', factIds: [], basis: 'records' as const }],
    instruction: null, model: null, promptVersion: null })),
});

const build = (m: MatterBodyV1, docType: string, sectionId: string, instruction: string | null = null) =>
  buildDocRequest({ matter: m, matterId: 'd1', docType, sectionId, instruction, requestId: 'r-1',
    today: '2026-12-31', passageText: () => null });

const sectionOf = (id: string): string => {
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === id)!;
  return definition.sections.find((section) => section.source === 'model')!.key;
};

const ROLE_WORDS = new Set(['petitioner', 'respondent', 'other_person']);
const quoted = (answer: string): string[] =>
  [...answer.matchAll(/"([^"]+)"/g)].map((one) => one[1] ?? '').filter((one) => !ROLE_WORDS.has(one));

const PAPERS: readonly { id: string; en: [string, string]; hi: [string, string] }[] = [
  { id: 'first_appeal', en: ['Appellant(s)', 'Respondent(s)'], hi: ['अपीलार्थी(गण)', 'प्रतिवादी(गण)'] },
  { id: 'second_appeal', en: ['Appellant(s)', 'Respondent(s)'], hi: ['अपीलार्थी(गण)', 'प्रतिवादी(गण)'] },
  { id: 'fafo', en: ['Appellant(s)', 'Respondent(s)'], hi: ['अपीलार्थी(गण)', 'प्रतिवादी(गण)'] },
  { id: 'special_appeal', en: ['Appellant(s)', 'Respondent(s)'], hi: ['अपीलार्थी(गण)', 'प्रतिवादी(गण)'] },
  { id: 'misc_application', en: ['Applicant(s)', 'Opposite party(ies)'], hi: ['आवेदक(गण)', 'प्रत्यर्थी(गण)'] },
  { id: 'condonation_application', en: ['Applicant(s)', 'Opposite party(ies)'], hi: ['आवेदक(गण)', 'प्रत्यर्थी(गण)'] },
  { id: 'early_hearing_application', en: ['Applicant(s)', 'Opposite party(ies)'], hi: ['आवेदक(गण)', 'प्रत्यर्थी(गण)'] },
  { id: 'amendment_application', en: ['Applicant(s)', 'Opposite party(ies)'], hi: ['आवेदक(गण)', 'प्रत्यर्थी(गण)'] },
  { id: 'substitution_application', en: ['Applicant(s)', 'Opposite party(ies)'], hi: ['आवेदक(गण)', 'प्रत्यर्थी(गण)'] },
  { id: 'criminal_application', en: ['Applicant(s)', 'Opposite party'], hi: ['आवेदक(गण)', 'प्रत्यर्थी'] },
  { id: 'injunction_application', en: ['Plaintiff', 'Defendant'], hi: ['वादी', 'प्रतिवादी'] },
  { id: 'replication', en: ['Plaintiff(s)', 'Defendant(s)'], hi: ['वादी(गण)', 'प्रतिवादी(गण)'] },
  { id: 'evidence_affidavit', en: ['Plaintiff', 'Defendant'], hi: ['वादी', 'प्रतिवादी'] },
];

describe('the side-words row of a paper that names its own sides', () => {
  for (const paper of PAPERS) {
    const definition = ALL_DEFINITIONS.find((entry) => entry.id === paper.id)!;
    const sectionId = definition.sections.find((section) => section.source === 'model')!.key;
    for (const lang of ['en', 'hi'] as const) {
      for (const stage of [0, 1, 2] as const) {
        it(`${paper.id} ${lang} stage ${String(stage)} carries the row and the register roles`, () => {
          const m = matter({ docTypeId: paper.id, draftLanguage: lang, applicationSides: 'applicant',
            sections: stage === 0 ? {} : { [sectionId]: draft(sectionId, stage) } });
          const request = build(m, paper.id, sectionId, stage === 0 ? null : 'Shorter');
          const row = request.matter.answers.find((entry) => entry.question === QUESTION);
          expect(row, 'no side-words row').toBeDefined();
          const [first, second] = lang === 'hi' ? paper.hi : paper.en;
          expect(quoted(row!.answer).slice(0, 2)).toEqual([first, second]);
          expect(row!.answer).toMatch(lang === 'hi' ? /न कहें।$/u : /Never .*\.$/);
          expect(request.matter.parties.map((party) => party.role)).toEqual(['petitioner', 'respondent']);
          if (definition.family === 'appeal') {
            expect(row!.answer).toMatch(lang === 'hi' ? /निचली अदालत/u : /court below/);
          }
        });
      }
    }
  }

  it('carries the row on a redraft as well as a first draft of a suit paper', () => {
    const m = matter({ docTypeId: 'replication', draftLanguage: 'en', sections: { reply: draft('reply', 2) } });
    const redraft = build(m, 'replication', 'reply', 'Shorter');
    expect(redraft.task).toBe('revise_section');
    expect(redraft.matter.answers.some((entry) => entry.question === QUESTION)).toBe(true);
  });

  it('adds no row for a general application without the stored mark, an old suit paper, a petition or an impleadment application', () => {
    for (const [id, over] of [
      ['misc_application', { applicationSides: undefined }],
      ['injunction_application', { paperLayout: undefined }],
      ['replication', { paperLayout: undefined }],
      ['evidence_affidavit', { paperLayout: undefined }],
      ['other_party_application', { docAnswers: { made_by_new_party: 'Yes' }, parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
        { id: 'na', role: 'other_person', order: 3, name: 'Taron Velwick', aliases: [], description: '' },
      ] }],
      ['first_appeal', { paperLayout: undefined }],
      ['petition', {}],
      ['stay', {}],
      ['interim_relief_application', { applicationSides: 'applicant' }],
      ['interim_order_application', { applicationSides: 'applicant' }],
    ] as const) {
      const definition = ALL_DEFINITIONS.find((entry) => entry.id === id)!;
      const sectionId = definition.sections.find((section) => section.source === 'model')!.key;
      const m = matter({ docTypeId: id, draftLanguage: 'en', ...over } as Partial<MatterBodyV1>);
      const request = build(m, id, sectionId);
      expect(request.matter.answers.some((entry) => entry.question === QUESTION), id).toBe(false);
      expect(request.matter.answers.some((entry) => entry.answer.includes('"Applicant"')), id).toBe(false);
    }
  });

  it('keeps the notice row and sends the same bytes for a notice', () => {
    const m = matter({ docTypeId: 'notice_tpa_106', draftLanguage: 'en',
      caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' } });
    const request = build(m, 'notice_tpa_106', 'notice_body');
    expect(request.matter.answers.some((entry) => entry.question === 'How this notice names the two sides')).toBe(true);
    expect(request.matter.answers.some((entry) => entry.question === QUESTION)).toBe(false);
    expect(request.matter.parties.map((party) => party.role)).toEqual(['sender', 'addressee']);
  });

  it('sends the same bytes for petition, stay, an old notice whose title prints Petitioner and Respondent, and every old draft of the other papers, both languages, first draft and redrafts', () => {
    const sha = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');
    const cases: readonly { id: string; sectionId?: string; over?: Partial<MatterBodyV1> }[] = [
      { id: 'petition' },
      { id: 'stay' },
      { id: 'notice_tpa_106', sectionId: 'notice_body',
        over: { paperLayout: undefined, caseDetails: { advocateName: 'Invented Advocate', counselFor: 'petitioner' } } },
      { id: 'first_appeal', over: { paperLayout: undefined } },
      { id: 'misc_application', over: { applicationSides: undefined } },
      { id: 'injunction_application', over: { paperLayout: undefined } },
      { id: 'other_party_application', over: { paperLayout: undefined, docAnswers: { made_by_new_party: 'Yes' } } },
    ];
    const seen: string[] = [];
    for (const one of cases) {
      const sectionId = one.sectionId ?? sectionOf(one.id);
      for (const lang of ['en', 'hi'] as const) {
        for (const stage of [0, 1, 2] as const) {
          const m = matter({ docTypeId: one.id, draftLanguage: lang, ...(one.over ?? {}),
            sections: stage === 0 ? {} : { [sectionId]: draft(sectionId, stage) } });
          const request = build(m, one.id, sectionId, stage === 0 ? null : 'Shorter');
          expect(request.matter.answers.some((entry) => entry.question === QUESTION), `${one.id} ${lang} ${String(stage)}`).toBe(false);
          // Where the title prints Petitioner and Respondent the whole request is what it was, byte for byte.
          expect('paperSides' in request.matter, `${one.id} ${lang} ${String(stage)}`).toBe(false);
          seen.push(`${one.id}|${lang}|${String(stage)}|${sha(request)}`);
        }
      }
    }
    expect(seen).toEqual(BASE_BYTES);
  });

  it('keeps every word of the app\'s side-words row whole in the sent body while the advocate\'s words are covered', () => {
    const m = matter({ docTypeId: 'misc_application', draftLanguage: 'hi', applicationSides: 'applicant',
      facts: [{ id: 'f1', text: 'Mirel Tandakar signed the invented deed.', source: 'advocate', status: 'confirmed',
        quote: null, createdAt: AT }] });
    const definition = ALL_DEFINITIONS.find((entry) => entry.id === 'misc_application')!;
    const request = build(m, 'misc_application', definition.sections.find((s) => s.source === 'model')!.key);
    const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
    const built = buildOutgoing('model', request as unknown as ModelRequest, map);
    if (!built.ok) throw new Error(`refused: ${built.code}`);
    for (const word of ['आवेदक(गण)', 'प्रत्यर्थी(गण)']) expect(built.body.json).toContain(word);
    expect(built.body.json).toContain(QUESTION);
    expect(built.body.json).not.toContain('Mirel Tandakar');
  });
});

// Retaken at the 1.58.0 join on the fixed test day 2026-12-31: the 1.57.1 bytes plus 1.58.0's new-draft rows and the
// demand amount an old draft follows from the cheque amount (see noticeQuestions.test.ts).
const BASE_BYTES: string[] = [
  'petition|en|0|7008c23e0df49103157ee9e1c1765016f6ede1f515d4e1bf607847ab66636f7d',
  'petition|en|1|91eeadc08d6307a6c0ba5639bba3ab7adf7dd1b51e555c449ec8aff4bf39c017',
  'petition|en|2|6962ec66df35f342d9fd30f4e480b9e6327de78ef43bb616a6d07af8873f15c6',
  'petition|hi|0|4b94f3715eb74345f9dfc44a8eaae0f66060954444a1b96d227cea0d00f0665a',
  'petition|hi|1|16629a42333c0638bbd4269d8e46b88c9e6d35c1dc80ddecd6cbcd288af227e4',
  'petition|hi|2|2053de8079c5a2a50d3da08afeccb976bf95235a042f2c3d2c0875a9343118be',
  'stay|en|0|35a8378494624e0b2b39682c1f753023e842dd03b4a53f7bb511e594d8de79cb',
  'stay|en|1|e1b987292ce57bd944091922047d59d65958eda72a46b08f490362d6dc293bf7',
  'stay|en|2|2ccfe62c7579382d7c2a6d071c4828fc7ae6a11059298d570ed549f0d4d95e35',
  'stay|hi|0|67ec5decba9d18dba74e9a6147e3e814eb9c6f148bad5df3602e9116c4c5e3d4',
  'stay|hi|1|78ea240aba0821bd74f658ec36b5d1c0d3b92cb9cbc7bc577dcab2b4889a96fd',
  'stay|hi|2|aefb28844301df288560d39df2e44b7bc6ed89151dc1e2c6724d5faeadd247ff',
  'notice_tpa_106|en|0|a2189325090b5a87726d30d1a95c603dc7f0c7f20a34b2c2278f3ad21c6c74a3',
  'notice_tpa_106|en|1|1e300e631e898a1a2e3b2dce102731a30f2a920964ca61ac6cd8b7fcc5af1b48',
  'notice_tpa_106|en|2|19e8c438d8baae0f3c5d32dd556721816985333e231a230e0e47080dd88e53f5',
  'notice_tpa_106|hi|0|dfdeeb974a4861911048f14fe3c5f96764dc5a7c82d4705ebe23c9448bb89ba6',
  'notice_tpa_106|hi|1|7eb9801bf2f59ea3754b950125b7c245e3849d9b579b09c93699d9e07d9282f6',
  'notice_tpa_106|hi|2|f0c0038faf25e044c2f901be67d3148d6242e0fbfcec376c1476dd3faa7146a6',
  'first_appeal|en|0|7d1ba217cbf4f6d09d5a76d020dbe7806779ff47fbd0ea633825bbfb88195fdf',
  'first_appeal|en|1|0646d13a4a2547e7c4094bc55cb0b70a05ccef2324683185fc98146342cdfb46',
  'first_appeal|en|2|0f7f0088bc47417d044f8abddb560ee83c35d30756e7956af1f8be8faa6e1f9c',
  'first_appeal|hi|0|701e5874860046d8b836d3d77cada4f46e443699357f5cd2cc500afed006c3ac',
  'first_appeal|hi|1|1200f734ea1ed429380017cb2c0746c5c3da6589eb5acbc2a3f0f8dad94acecd',
  'first_appeal|hi|2|396f1b5c3a543b308299b21906bef8bcc5959898a17a45e7a3d8c6ff76f0acbe',
  'misc_application|en|0|245c67eb63a7403632b1f4672ba16cc905f2f803faf29f7451d72a36e88f75bf',
  'misc_application|en|1|a72f6e8cc74b5bc4297edbcd5bfe43abaf584476b1d63910e476c0fde404068c',
  'misc_application|en|2|6d0a764f13ce987ac4e71b0832cb1039a3197e10dbebbee0d96e35f122eecf24',
  'misc_application|hi|0|54606e0726f8bb06283b9164072d07d77f37ac3fb22db4bc4f70c3a16dd67072',
  'misc_application|hi|1|e3f365c422c3bda8777ac68d7a98eb703e817230fc332f42139e95ffe8cd4824',
  'misc_application|hi|2|735ca2bd84f54fb6ea4f73aad5ac773d7862d4a46bb8d2e2abfb310cccd0517c',
  'injunction_application|en|0|55f9acebc1fe5f210954fbecc4ea9918ebb189af8bea5921cc986b5bdb3d3c95',
  'injunction_application|en|1|f9943a5d06a3a84aea27d3fab94764cfac8461f880f1afa7ac2846f70f074519',
  'injunction_application|en|2|25ff66e5a98ff0b65f3139a5ceaa60ab83598bc7c0ef5dfcd3064ab8e9c46dc9',
  'injunction_application|hi|0|28e8326cbc4360569735aa4b18868d69723b3c7088a6799c8fc1396fa755b713',
  'injunction_application|hi|1|4e0e41efda7c7058dab71b9bcda8cd2ed89c0deba6d4f5577e2adce8986c66f8',
  'injunction_application|hi|2|77afb1ce68ea72c6ddecc4c926a46107306a0dbbad6e943fc19eef4664f1c897',
  'other_party_application|en|0|1f50711e1c2c97dd96d3db52fbf2d13e3bfffd56a03c8017af6b95a06180acb0',
  'other_party_application|en|1|57326fc8b4921609b6edcddfef1605e2ae01316541b202b6f7f1c418bb1cbd44',
  'other_party_application|en|2|8ecc1b66e863784b48475d866ca77bab0a1398c369e7df7924bd3836e8a88a1d',
  'other_party_application|hi|0|91596f3cd4b31ec73444a2106c59f954d2141a1cbbbb575976fcf7bdb11248b4',
  'other_party_application|hi|1|ff9ac70bf6d536527ca4997836dcc7e2bb55aa607f4a611c66107ff245d9d245',
  'other_party_application|hi|2|1d1dddbe3f39759aa0b2460edf651df3c30d36c41cbf13b5154200408f3a8453',
];
