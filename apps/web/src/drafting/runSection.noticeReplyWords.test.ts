// A model reply that names the notice's sides in the notice's own words — my client [[PARTY_1]], the drawer
// [[PARTY_2]] or you — brings the registered names back right and raises no warning from the role checks, with the
// party numbers the other way round too. Invented data only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildMaskMapFromParties, unmaskDeep } from '@arzi/core/masking';
import { canonicalPartyMarks, settlePartyMarks } from '@arzi/core/partyMarks';
import { findContradictions } from '@arzi/core/consistency';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { withOldNamesHeld } from './partyNames';
import { buildDocRequest } from '../app/useDrafting';
import { buildOutgoing } from './outgoing';
import { withRequestHidden } from './docAnswerNames';

const AT = '2026-12-13T10:00:00.000Z';
const bodyDraft = (text: string): SectionDraft => ({ sectionId: 'notice_body', status: 'drafted', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: AT,
    paragraphs: [{ id: 'b1', text, factIds: [], basis: null }], instruction: null, model: null, promptVersion: null }] });
const matter = (body: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, docTypeId: 'notice_ni_138', draftLanguage: 'en',
  caseDetails: { advocateName: 'Invented Advocate' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The cheque was issued against an invented debt.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: { notice_body: bodyDraft(body) }, questions: [],
  earlierProceedingRefs: [], authorities: [], confirmations: [], paperLayout: 2,
} as unknown as MatterBodyV1);

const saved = (m: MatterBodyV1, reply: string): { text: string; matter: MatterBodyV1 } => {
  const definition = ALL_DEFINITIONS.find((d) => d.id === 'notice_ni_138')!;
  const request = buildDocRequest({ matter: m, matterId: 'd1', docType: 'notice_ni_138', sectionId: 'notice_body',
    instruction: null, requestId: 'r-1', passageText: () => null });
  const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
  const built = buildOutgoing('model', request as unknown as ModelRequest, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  expect(built.body.json).not.toContain('Zorvan Quillfeather');
  const parsed = { id: 'b1', text: canonicalPartyMarks(reply, map), factIds: [] as string[] };
  const unmasked = unmaskDeep([parsed], map).map((p) => ({ ...p, text: settlePartyMarks(p.text, map) }));
  const text = unmasked[0]?.text ?? '';
  return { text, matter: { ...m, sections: { ...m.sections, notice_body: bodyDraft(text) } } };
};

describe('a notice reply in the notice\'s own words', () => {
  it('brings the names back right and raises no role warning', () => {
    const m = matter('Draft.');
    const { text, matter: after } = saved(m, 'my client [[PARTY_1]], the drawer [[PARTY_2]] or you.');
    expect(text).toBe('my client Zorvan Quillfeather, the drawer Mirel Tandakar or you.');
    // No consistency warning, in particular no party role mismatch.
    expect(findContradictions(after, DEFAULT_TEMPLATE, (() => { let n = 0; return () => `c-${++n}`; })())
      .filter((c) => c.kind === 'party_role_mismatch')).toEqual([]);
    // No party-name warning: the section is not held as stale by partyNames.
    expect(withOldNamesHeld(after, 'notice_body', after.parties, undefined)).toBe(after);
  });

  it('brings the names back right with the party numbers the other way round', () => {
    const m = matter('Draft.');
    const { text, matter: after } = saved(m, 'my client [[PARTY_2]], the drawer [[PARTY_1]] or you.');
    expect(text).toBe('my client Mirel Tandakar, the drawer Zorvan Quillfeather or you.');
    expect(findContradictions(after, DEFAULT_TEMPLATE, (() => { let n = 0; return () => `c-${++n}`; })())
      .filter((c) => c.kind === 'party_role_mismatch')).toEqual([]);
    expect(withOldNamesHeld(after, 'notice_body', after.parties, undefined)).toBe(after);
  });
});
