// Finding 2: the metadata patched beside a save belongs to the record the editor saves to now. When the draft opened
// here was deleted elsewhere and the typed words survive in a conflict copy, the copy's meta.court is written too.
// Invented data only.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftRecord } from '@arzi/core/types';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const PARTY: Party = { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'a teacher' };
const COURT = 'Invented Court Line';
const now = (): string => NOW;
const nextId = (): string => 'copy-1';
const oneToken = (): string => 'fake-id-token';
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
const nothing = (): undefined => undefined;

afterEach(() => {
  cleanup();
});

describe('MatterWorkspace: metadata beside a save follows the record it was written to', () => {
  it('patches the court on the conflict copy when the original draft was deleted elsewhere', async () => {
    const body = { ...emptyMatter(), parties: [PARTY], caseDetails: { court: COURT },
      bareFacts: 'Zorvan Quillfeather was evicted.' } as unknown as Record<string, unknown>;
    const fake = fakeStore([record({ id: 'd1' }, body)]);
    render(
      <MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={oneToken} accountKey="sub-0001"
        fetchImpl={noRequest} now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />,
    );
    const box = (await screen.findByLabelText('Bare facts')) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Zorvan Quillfeather was evicted in winter.' } });

    // Another device tombstones the open draft while the words are still pending here.
    const gone = record({ id: 'd1', versions: { [DEVICE]: 2 }, revision: 2, deleted: true,
      updatedAt: '2026-12-12T11:00:00.000Z' }, body);
    fake.rows.set('d1', gone);

    fireEvent.blur(box);
    await waitFor(() => expect(fake.rows.get('copy-1')).toBeDefined());
    await waitFor(() => expect((fake.rows.get('copy-1') as DraftRecord | undefined)?.meta.court).toBe(COURT));
    const copy = fake.rows.get('copy-1') as DraftRecord;
    expect((copy.body as unknown as MatterBodyV1).bareFacts).toBe('Zorvan Quillfeather was evicted in winter.');
  }, 15000);
});
