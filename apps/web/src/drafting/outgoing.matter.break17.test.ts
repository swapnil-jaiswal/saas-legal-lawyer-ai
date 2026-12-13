// A draft request built from a real matter, as the app builds it: the annexure titles, the instruction and paragraphs
// of an earlier revision, and the current revision the model is asked to revise all reach the relay with every party
// name behind a token, and with nothing else changed. The tests beside this one hand the builder a PromptMatter they
// wrote themselves; this one starts from a stored matter and the real buildSectionRequest, so a field the request
// builder drops, adds or renames is seen here and nowhere else.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, unmaskDeep } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildSectionRequest } from '@arzi/core/sections';
import { buildOutgoing } from './outgoing';

const AT = '2026-12-13T10:00:00.000Z';
const NAME_IN_BODY = /tandakar|quillfeather|miru/i;

const party = (id: string, role: M.PartyRole, order: number, name: string, aliases: string[]): M.Party =>
  ({ id, role, order, name, aliases, description: '' });

/** A matter whose every text field speaks of a party: the annexure title, the earlier revision, the current one. */
const storedMatter = (): M.MatterBodyV1 => {
  const m = emptyMatter();
  m.bareFacts = 'Mirel Tandakar was not heard before the order was passed.';
  m.parties = [
    party('pa', 'petitioner', 1, 'Mirel Tandakar', ['Miru']),
    party('pb', 'respondent', 2, 'Zorvan Quillfeather', []),
  ];
  m.facts = [{ id: 'f1', source: 'advocate', status: 'confirmed', createdAt: AT, quote: null,
    text: 'Zorvan Quillfeather passed the order without hearing Mirel Tandakar' }];
  m.annexures = [{ id: 'a1', label: 'PA-1', date: null, attached: true, scanned: false,
    description: 'Order dated 4 January 2024 passed against Mirel Tandakar' }];
  m.sections = { facts: { sectionId: 'facts', status: 'drafted', currentRev: 2, staleBecause: null, revisions: [
    { rev: 1, createdAt: AT, model: null, promptVersion: null, instruction: 'Set the respondent as Zorvan Quillfeather',
      paragraphs: [{ id: 'p1', text: 'Zorvan Quillfeather passed the order on 4 January 2024.', factIds: ['f1'], basis: null }] },
    { rev: 2, createdAt: AT, model: null, promptVersion: null, instruction: null,
      paragraphs: [{ id: 'p2', text: 'Mirel Tandakar was not heard.', factIds: ['f1'], basis: null }] },
  ] } };
  return m;
};

describe('a revision of a stored draft', () => {
  it('sends the annexure title, the earlier instruction and both revisions with the names behind tokens only', () => {
    const m = storedMatter();
    const request = buildSectionRequest({ m, matterId: 'matter-1', requestId: 'request-1', sectionId: 'facts',
      instruction: 'Say that Mirel Tandakar was not heard', passageText: () => null });
    // The real builder makes a revision of this matter, and the current revision is the one it revises.
    expect(request.task).toBe('revise_section');

    const map = buildMaskMapFromParties(m.parties);
    const result = buildOutgoing('model', request, map);
    // An ordinary revision of a matter whose names the register holds is sent, not refused.
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const json = result.body.json;
    expect(json).not.toMatch(NAME_IN_BODY);
    const parsed = JSON.parse(json) as {
      matter: { annexures: { description: string }[] };
      instruction: string;
      current: { paragraphs: { text: string }[] };
    };
    // The three places a name is written, each behind its token.
    expect(parsed.matter.annexures[0]?.description).toBe('Order dated 4 January 2024 passed against [[PARTY_1]]');
    expect(parsed.instruction).toBe('Say that [[PARTY_1]] was not heard');
    expect(parsed.current.paragraphs[0]?.text).toBe('[[PARTY_1]] was not heard.');
    // Nothing lost and nothing added: the body put back through the map is the request the builder made.
    expect(unmaskDeep(parsed, map)).toEqual(request);
  });

  it('masks the alias a draft uses for a party, and puts the register spelling back', () => {
    // A draft may name a party by an alias. The alias is masked with the party's own token, so the text that comes
    // back is the register's main spelling: the model never sees the alias, and the advocate's draft reads as the
    // cause title does.
    const m = storedMatter();
    const request = buildSectionRequest({ m, matterId: 'matter-1', requestId: 'request-2', sectionId: 'facts',
      instruction: 'Take out the words about Miru', passageText: () => null });
    const map = buildMaskMapFromParties(m.parties);
    const result = buildOutgoing('model', request, map);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body.json).not.toMatch(NAME_IN_BODY);
    const parsed = JSON.parse(result.body.json) as { instruction: string };
    expect(parsed.instruction).toBe('Take out the words about [[PARTY_1]]');
    expect((unmaskDeep(parsed, map) as { instruction: string }).instruction).toBe('Take out the words about Mirel Tandakar');
  });
});
