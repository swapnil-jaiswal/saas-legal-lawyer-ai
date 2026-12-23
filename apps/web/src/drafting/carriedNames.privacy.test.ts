// F1, privacy, end to end: the real builder, the real guard and the real relay client, with a relay fake that keeps
// every request it is sent. No name of the old case may stand in one, whatever was ticked. Invented names only.
import { describe, expect, it, vi } from 'vitest';
import type { ModelRequest } from '@arzi/core/api';
import type { DocTypeId } from '@arzi/core/doctype';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties, findUnmasked, mask } from '@arzi/core/masking';
import type { Fact, MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildPaperFromCase } from '@arzi/core/newPaper';
import type { DraftRecord } from '@arzi/core/types';
import { startPaper } from '../app/startPaper';
import { buildDocRequest } from '../app/useDrafting';
import { withRequestHidden } from './docAnswerNames';
import { createModelClient } from './modelClient';
import { buildOutgoing } from './outgoing';

const AT = '2031-03-01T10:00:00.000Z';
const NAMES = /zorvan|quillfeather|quill|feather|mirel|tandakar|zentapur/i;
const PARTIES: Party[] = [
  { id: 'a', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Zorvan Bhai'], description: '' },
  { id: 'b', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  { id: 'h', role: 'other_person', order: 3, name: 'Zentapur School', aliases: [], description: '', hidden: true }];

/** The relay fake: it keeps the body of every request and answers that it is busy. */
const relay = () => {
  const sent: string[] = [];
  const fetchImpl = vi.fn(async (_url: unknown, init?: RequestInit) => {
    sent.push(String(init?.body));
    return new Response('{}', { status: 503 });
  });
  const client = createModelClient({ baseUrl: 'https://relay.example.com', getIdToken: () => 'made-up', fetchImpl: fetchImpl as typeof fetch });
  return { sent, client };
};
const fact = (text: string): Fact => ({ id: 'f1', text, source: 'advocate', status: 'confirmed', quote: null, createdAt: AT });

/** Drafts one section the way the workspace does and hands the body to the relay client. */
const sendSection = async (matter: MatterBodyV1, docType: DocTypeId, sectionId: string): Promise<string> => {
  const { sent, client } = relay();
  const request = buildDocRequest({ matter, matterId: 'm1', docType, sectionId, instruction: null, requestId: 'r1', passageText: () => null });
  const map = withRequestHidden(buildMaskMapFromParties(matter.parties), definitionFor(docType), matter, request);
  const body = buildOutgoing('model', request as unknown as ModelRequest, map);
  if (!body.ok) throw new Error(body.message);
  await client.call(body.body);
  expect(sent).toHaveLength(1);
  return sent[0] ?? '';
};

describe('names carried over from an old case', () => {
  const source: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'petition', parties: PARTIES,
    facts: [fact('ZORVAN BHAI met Mirel Tandakar at zentapur school.')],
    impugnedOrder: { text: 'Mirel Tandakar shall seal the shop.', date: '2031-01-05', authority: 'Tehsildar', reference: 'R-1' },
    chronology: [{ id: 'c1', date: '2031-01-09', dateText: '9 January 2031', event: 'mirel tandakar sealed Zentapur School.',
      factIds: ['f1'], annexureId: null, quote: null, status: 'confirmed' }] };
  const all = { parties: true, court: true, case_number: true, advocate: true, facts: true, chronology: true,
    impugned_order: true, bare_facts: true };
  const paper = (id: DocTypeId, parties: boolean): MatterBodyV1 =>
    ({ ...buildPaperFromCase({ source, sourceId: 'case-source-1', picks: { ...all, parties }, roles: {} }), docTypeId: id });

  it('never reach the relay in clear from the new paper', async () => {
    for (const [id, section] of [['early_hearing_application', 'application'], ['counter_affidavit', 'preliminary_submissions']] as const) {
      const json = await sendSection(paper(id, true), id, section);
      expect(json, id).not.toMatch(NAMES);
      expect(json, id).toContain('[[PARTY_1]]');
      expect(json, id).toContain('seal the shop');
    }
  });

  it('stay hidden when the parties were not ticked and a new party was typed', async () => {
    const bare = paper('early_hearing_application', false);
    const typed: Party = { id: 'n', role: 'petitioner', order: 9, name: 'Kestrin Vayalor', aliases: [], description: '' };
    const json = await sendSection({ ...bare, parties: [typed, ...bare.parties] }, 'early_hearing_application', 'application');
    expect(json).toContain('seal the shop');
    expect(json).not.toMatch(NAMES);
    expect(json).not.toMatch(/kestrin|vayalor/i);
  });

  // Decision (a): there is no separate hidden-name confirm step in startPaper. The carry choice confirms roles only;
  // buildPaperFromCase carries every hidden word, and the usual hiding and confirm-masked-text runs at send.
  it('carries hidden words without a confirm step in startPaper, and masks a carried text with their register', async () => {
    const hiddenSource: MatterBodyV1 = { ...source, parties: PARTIES,
      bareFacts: 'Zentapur School shut its gate.', facts: [], chronology: [] };
    const record = (body: MatterBodyV1): DraftRecord => ({ schemaVersion: 1, body, meta: { id: 'old',
      title: 'Invented matter', status: 'in_progress', dueDate: null, urgent: false, nextDate: null, orderNote: '',
      paperSize: 'legal', createdAt: AT, updatedAt: AT, versions: { d: 1 }, revision: 1, deleted: false } });
    const made: MatterBodyV1[] = [];
    const result = await startPaper(
      { title: 'Early hearing', paperSize: 'A4', docType: 'early_hearing_application', draftLanguage: 'en' },
      { picks: { parties: true, court: false, case_number: false, advocate: false, facts: false, chronology: false,
        impugned_order: false, bare_facts: true }, roles: {}, rolesConfirmed: true },
      { flush: async () => true, read: async () => record(hiddenSource),
        create: async (_form, startBody) => { made.push(startBody); return 'made'; } });
    expect(result).toEqual({ ok: true, id: 'made' });
    const created = made[0];
    expect(created).toBeDefined();
    if (created === undefined) return;
    // Every hidden word of the old case is in the new body's register, with no further confirmation.
    expect(created.parties.some((one) => one.name === 'Zentapur School' && one.hidden === true)).toBe(true);
    const map = buildMaskMapFromParties(created.parties);
    const masked = mask(created.bareFacts, map);
    expect(masked).not.toMatch(/zentapur/i);
    expect(findUnmasked(masked, map)).toEqual([]);
    const json = await sendSection(created, 'early_hearing_application', 'application');
    expect(json).not.toMatch(NAMES);
  });
});
