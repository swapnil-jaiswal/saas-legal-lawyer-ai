// A party registered under the name of a side word must never make the relay refuse a draft. When masking changes any
// of the two words of matter.paperSides, the whole field is left out of the sent body; every other hiding stays as
// it was. Invented names and words only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { PAPER_CHOICES_KEY } from '@arzi/core/paperChoices';
import { buildDocRequest } from '../app/useDrafting';
import { withRequestHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';
// The relay's own request check is read by a path no bundler follows, so the web type check does not take in the
// relay's worker-only sources.
const RELAY_MODEL = '../../../relay/src/routes/model';
const relayCheck = async (body: unknown): Promise<unknown> => {
  const module = await import(/* @vite-ignore */ RELAY_MODEL) as { parseRequest: (value: unknown) => unknown };
  return module.parseRequest(body);
};

const AT = '2026-12-13T10:00:00.000Z';
const MATTER_ID = '1a2b3c4d-1111-4111-8111-111111111111';

const EN_SIDES = { petitioner: 'Appellant', respondent: 'Respondent' };
const HI_SIDES = { petitioner: 'अपीलार्थी', respondent: 'प्रतिवादी' };

const matter = (lang: 'en' | 'hi', partyName: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: partyName, aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The order was passed against the petitioner on an invented date.',
    source: 'advocate', status: 'confirmed', quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], paperLayout: 2, docTypeId: 'first_appeal', draftLanguage: lang,
});

const sectionOf = (id: string): string => {
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === id)!;
  return definition.sections.find((section) => section.source === 'model')!.key;
};

const sentBody = (m: MatterBodyV1, docType = 'first_appeal') => {
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === docType)!;
  const request = buildDocRequest({ matter: m, matterId: MATTER_ID, docType, sectionId: sectionOf(docType),
    instruction: null, requestId: 'req-1', today: '2026-12-13', passageText: () => null });
  const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
  const built = buildOutgoing('model', request as unknown as ModelRequest, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  return { request, json: built.body.json, sent: JSON.parse(built.body.json) as {
    matter: { paperSides?: unknown } } };
};

describe('masking the drafting request when a party is registered with the name of a side word', () => {
  it('leaves the two English side words as they are when the party name is not one of them', async () => {
    const m = matter('en', 'Zorvan Quillfeather');
    const { request, json, sent } = sentBody(m);
    expect((request.matter as { paperSides?: unknown }).paperSides).toEqual(EN_SIDES);
    expect(sent.matter.paperSides).toEqual(EN_SIDES);
    expect(json).not.toContain('Zorvan Quillfeather');
    expect(await relayCheck(sent)).not.toBeNull();
  });

  it('leaves the whole paperSides field out of the sent English body when masking changes a word', async () => {
    const m = matter('en', 'Appellant');
    const { request, json, sent } = sentBody(m);
    expect((request.matter as { paperSides?: unknown }).paperSides).toEqual(EN_SIDES);
    // Either the two words travel unchanged or the field does not travel at all.
    if ('paperSides' in sent.matter) expect(sent.matter.paperSides).toEqual(EN_SIDES);
    expect(json).not.toContain('paperSides');
    // Hiding stays as it was: the party name is still hidden wherever it appears.
    expect(json).not.toContain('Appellant');
    expect(json).toContain('[[PARTY_1]]');
    expect(await relayCheck(sent)).not.toBeNull();
  });

  it('leaves the whole paperSides field out of the sent Hindi body when masking changes a word', async () => {
    const m = matter('hi', 'अपीलार्थी');
    const { request, json, sent } = sentBody(m);
    expect((request.matter as { paperSides?: unknown }).paperSides).toEqual(HI_SIDES);
    if ('paperSides' in sent.matter) expect(sent.matter.paperSides).toEqual(HI_SIDES);
    expect(json).not.toContain('paperSides');
    expect(json).not.toContain('अपीलार्थी');
    expect(json).toContain('[[PARTY_1]]');
    expect(await relayCheck(sent)).not.toBeNull();
  });
});

// A general application whose title prints Applicant/Applicants and Opposite party/parties, two petitioners on the
// first side and one respondent on the other. Invented names only.
const applicationMatter = (lang: 'en' | 'hi', first: string, second: string): MatterBodyV1 => ({
  ...matter(lang, first),
  docTypeId: 'misc_application',
  applicationSides: 'applicant',
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: first, aliases: [], description: '' },
    { id: 'pb', role: 'petitioner', order: 2, name: second, aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 3, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  [PAPER_CHOICES_KEY]: { partyLabelsByCount: true },
} as MatterBodyV1);

describe('a party registered under the singular of a printed plural side word', () => {
  afterEach(() => { vi.unstubAllEnvs(); });

  it('English: party Applicant, the title prints Applicants: the request is made and the field is left out', async () => {
    const m = applicationMatter('en', 'Applicant', 'Zorvan Quillfeather');
    const { request, json, sent } = sentBody(m, 'misc_application');
    expect((request.matter as { paperSides?: unknown }).paperSides)
      .toEqual({ petitioner: 'Applicants', respondent: 'Opposite party' });
    expect('paperSides' in sent.matter).toBe(false);
    expect(json).not.toContain('paperSides');
    // No registered name leaves in clear, and the name is still hidden where it stood.
    expect(json).not.toContain('Applicant');
    expect(json).not.toContain('Zorvan Quillfeather');
    expect(json).toContain('[[PARTY_1]]');
    expect(await relayCheck(sent)).not.toBeNull();
  });

  it('Hindi: party प्रार्थी, the title prints प्रार्थीगण: the request is made and the field is left out', async () => {
    vi.stubEnv('VITE_HINDI_LINES', 'on');
    const m = applicationMatter('hi', 'प्रार्थी', 'Zorvan Quillfeather');
    const { request, json, sent } = sentBody(m, 'misc_application');
    expect((request.matter as { paperSides?: unknown }).paperSides)
      .toEqual({ petitioner: 'प्रार्थीगण', respondent: 'विपक्षी' });
    expect('paperSides' in sent.matter).toBe(false);
    expect(json).not.toContain('paperSides');
    // The registered name stands nowhere as a word of its own.
    expect(/(?<![\p{L}\p{M}])प्रार्थी(?![\p{L}\p{M}])/u.test(json)).toBe(false);
    expect(json).toContain('[[PARTY_1]]');
    expect(await relayCheck(sent)).not.toBeNull();
  });

  it('ordinary names: the field is present with the title\'s words, in both languages', async () => {
    const en = sentBody(applicationMatter('en', 'Zorvan Quillfeather', 'Tavish Kordal'), 'misc_application');
    expect(en.sent.matter.paperSides).toEqual({ petitioner: 'Applicants', respondent: 'Opposite party' });
    expect(en.json).toContain('Applicants');
    expect(await relayCheck(en.sent)).not.toBeNull();
    vi.stubEnv('VITE_HINDI_LINES', 'on');
    const hi = sentBody(applicationMatter('hi', 'Zorvan Quillfeather', 'Tavish Kordal'), 'misc_application');
    expect(hi.sent.matter.paperSides).toEqual({ petitioner: 'प्रार्थीगण', respondent: 'विपक्षी' });
    expect(hi.json).toContain('प्रार्थीगण');
    expect(await relayCheck(hi.sent)).not.toBeNull();
  });
});
