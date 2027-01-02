// The document-type request builder lives in core so a script outside the browser can build the same request the
// site sends. Invented data only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from './matter';
import { ALL_DEFINITIONS } from './doctypes';
import { buildDocRequest } from './docRequest';

const webPath = '../../../apps/web/src/app/useDrafting';
const { buildDocRequest: webBuildDocRequest } = await import(webPath) as {
  buildDocRequest: (input: unknown) => unknown;
};

const AT = '2026-12-13T10:00:00.000Z';
const TYPES = ['notice_ni_138', 'first_appeal', 'replication'] as const;
const sectionOf = (id: string): string => ALL_DEFINITIONS.find((d) => d.id === id)!.sections[0]!.key;

const matter = (docType: string, lang: 'en' | 'hi'): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', docTypeId: docType, draftLanguage: lang,
  impugnedOrder: null, bareFacts: 'Invented bare facts.', reliefSought: 'Invented relief.',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'r1', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The cheque was issued against an invented debt.', source: 'advocate',
    status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [],
  sections: {
    [sectionOf(docType)]: { sectionId: sectionOf(docType), status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: ['f1'], basis: null }] }] },
  },
}) as unknown as MatterBodyV1;

const build = (matterBody: MatterBodyV1, docType: string, sectionId: string, instruction: string | null) => ({
  matter: matterBody, matterId: 'd-1', docType, sectionId, instruction, requestId: 'r-1',
  passageText: (): string | null => null, today: '2030-02-01',
});

describe('docRequest in core', () => {
  for (const docType of TYPES) {
    for (const lang of ['en', 'hi'] as const) {
      it(`core and the web wrapper build deep-equal requests and leave the input alone (${docType} ${lang})`, () => {
        const m = matter(docType, lang);
        const before = JSON.stringify(m);
        const input = build(m, docType, sectionOf(docType), null) as unknown as Parameters<typeof buildDocRequest>[0];
        const core = buildDocRequest({ ...input, hindiLines: false });
        const web = webBuildDocRequest(build(m, docType, sectionOf(docType), null));
        expect(web).toEqual(core);
        expect(JSON.stringify(m)).toBe(before);
        expect(JSON.stringify(input.matter)).toBe(before);
      });
    }
  }
});
