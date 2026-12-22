// F1, privacy, end to end: the real builder, the real guard and the real relay client, with a relay fake that keeps
// every request it is sent. No name of the old case may stand in one, whatever was ticked. Invented names only.
import { describe, expect, it, vi } from 'vitest';
import type { ModelRequest } from '@arzi/core/api';
import type { DocTypeId } from '@arzi/core/doctype';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import type { Fact, MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildPaperFromCase } from '@arzi/core/newPaper';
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
    ({ ...buildPaperFromCase({ source, picks: { ...all, parties }, roles: {} }), docTypeId: id });

  it('never reach the relay in clear from the new paper', async () => {
    for (const [id, section] of [['early_hearing_application', 'application'], ['counter_affidavit', 'preliminary_submissions']] as const) {
      const json = await sendSection(paper(id, true), id, section);
      expect(json, id).not.toMatch(NAMES);
      expect(json, id).toContain('[[PARTY_1]]');
      expect(json, id).toContain('sealed');
    }
  });

  it('stay hidden when the parties were not ticked and a new party was typed', async () => {
    const bare = paper('early_hearing_application', false);
    const typed: Party = { id: 'n', role: 'petitioner', order: 9, name: 'Kestrin Vayalor', aliases: [], description: '' };
    const json = await sendSection({ ...bare, parties: [typed, ...bare.parties] }, 'early_hearing_application', 'application');
    expect(json).toContain('sealed');
    expect(json).not.toMatch(NAMES);
    expect(json).not.toMatch(/kestrin|vayalor/i);
  });
});
