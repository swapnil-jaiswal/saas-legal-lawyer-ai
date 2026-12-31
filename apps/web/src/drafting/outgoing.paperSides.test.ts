// A party registered under the name of a side word must never make the relay refuse a draft. When masking changes any
// of the four words of matter.paperSides, the whole field is left out of the sent body; every other hiding stays as
// it was. Invented names and words only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties } from '@arzi/core/masking';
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

const EN_SIDES = { petitioner: { one: 'Appellant', many: 'Appellants' },
  respondent: { one: 'Respondent', many: 'Respondents' } };
const HI_SIDES = { petitioner: { one: 'अपीलार्थी', many: 'अपीलार्थीगण' },
  respondent: { one: 'प्रतिवादी', many: 'प्रतिवादीगण' } };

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

const sentBody = (m: MatterBodyV1) => {
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === 'first_appeal')!;
  const request = buildDocRequest({ matter: m, matterId: MATTER_ID, docType: 'first_appeal',
    sectionId: sectionOf('first_appeal'), instruction: null, requestId: 'req-1', today: '2026-12-13',
    passageText: () => null });
  const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
  const built = buildOutgoing('model', request as unknown as ModelRequest, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  return { request, json: built.body.json, sent: JSON.parse(built.body.json) as {
    matter: { paperSides?: unknown } } };
};

describe('masking the drafting request when a party is registered with the name of a side word', () => {
  it('leaves the four English side words as they are when the party name is not one of them', async () => {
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
    // Either the four words travel unchanged or the field does not travel at all.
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
