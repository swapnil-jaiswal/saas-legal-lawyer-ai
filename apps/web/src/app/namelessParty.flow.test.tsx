// A draft that holds a nameless party row opens again and the row can be removed; a new party's sheet closed without
// a name leaves no stored row; and an empty row beside a named party adds nothing to the outgoing request.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { buildOutgoing } from '../drafting/outgoing';

const blank: Party = { id: 'p0', role: 'other_person', order: 1, name: '', aliases: [], description: '', roleChosen: false };
const zorvan: Party = { id: 'p1', role: 'petitioner', order: 2, name: 'Zorvan Quillfeather', aliases: [], description: '' };
const mirel: Party = { id: 'p2', role: 'respondent', order: 3, name: 'Mirel Tandakar', aliases: [], description: '' };

let idn = 0;
const mount = (body: MatterBodyV1) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={fakeStore([record({ id: 'd1', title: 'Invented flow writ' }, body)]).store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
      now={() => NOW}
      newId={() => `id-${++idn}`}
      onRelayCall={() => undefined}
      onClose={() => undefined}
    />,
  );

const register = (): HTMLElement => document.getElementById('party-register') as HTMLElement;
const rows = (): HTMLElement[] => [...register().querySelectorAll('li.party-row')] as HTMLElement[];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a draft whose stored body holds a nameless party row', () => {
  it('opens without the cannot-be-read notice, and the empty row can be removed', async () => {
    mount({ ...emptyMatter(), parties: [blank, zorvan, mirel] });
    await screen.findByRole('heading', { level: 1, name: 'Invented flow writ' });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(register()).not.toBeNull();
    expect(rows()).toHaveLength(3);
    // The empty row shows blank and opens its sheet; Remove asks once, then drops it.
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'Edit' }));
    const sheet = await screen.findByRole('dialog');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Remove' }));
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows().map((row) => row.textContent ?? '').join('\n')).not.toContain('New party');
  });

  it('creates no stored row when Add party is closed without a name typed', async () => {
    mount({ ...emptyMatter(), parties: [zorvan, mirel] });
    await screen.findByRole('heading', { level: 1, name: 'Invented flow writ' });
    expect(rows()).toHaveLength(2);
    fireEvent.click(register().querySelector('#party-register-add') as HTMLElement);
    const sheet = await screen.findByRole('dialog');
    await waitFor(() => expect(rows()).toHaveLength(3));
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(rows()).toHaveLength(2));
  });
});

describe('the outgoing request with an empty row beside a named party', () => {
  const request = {
    matterId: 'm1', requestId: 'r1', task: 'draft_section' as const, sectionId: 'facts',
    matter: {
      parties: [{ name: '', role: 'petitioner' as const, description: '' },
        { name: 'Mirel Tandakar', role: 'respondent' as const, description: 'officer' }],
      facts: [{ id: 'f1', text: 'Mirel Tandakar was heard.' }],
    },
    context: [], authorities: [],
  };
  it('masks the named party, adds nothing for the empty one, and still refuses a register with no name at all', () => {
    const map = buildMaskMapFromParties([blank, { id: 'p2', name: 'Mirel Tandakar', order: 2, aliases: [] }]);
    expect(map.entries).toHaveLength(1);
    const sent = buildOutgoing('model', request as never, map);
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.body.json).not.toContain('Mirel');
    expect(sent.body.json).not.toContain('Tandakar');
    expect(sent.body.json).toContain('[[PARTY_2]]');
    // Only the empty row in the register: nothing can be masked, so free text is refused as before.
    const empty = buildMaskMapFromParties([blank]);
    expect(buildOutgoing('model', request as never, empty)).toMatchObject({ ok: false, code: 'unmasked_name' });
  });

  it('never sends an alias held by a nameless party', () => {
    const map = buildMaskMapFromParties([
      { id: 'p0', name: '', order: 1, aliases: ['Zorvan Quillfeather'] },
      { id: 'p2', name: 'Mirel Tandakar', order: 2, aliases: [] },
    ]);
    const withAlias = {
      ...request,
      matter: { ...request.matter, facts: [{ id: 'f1', text: 'Zorvan Quillfeather met Mirel Tandakar.' }] },
    };
    const sent = buildOutgoing('model', withAlias as never, map);
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.body.json).not.toContain('Zorvan');
    expect(sent.body.json).not.toContain('Quillfeather');
    expect(sent.body.json).not.toContain('Mirel');
    expect(sent.body.json).not.toContain('Tandakar');
    expect(sent.body.json).toContain('[[PARTY_1]]');
    expect(sent.body.json).toContain('[[PARTY_2]]');
  });
});
