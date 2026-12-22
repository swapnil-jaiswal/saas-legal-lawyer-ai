// A key typed in the facts box and a press of "Check what will be sent" right after it: the preview that opens must
// read the newest text, not a deferred copy of it. The masking of the parties' names, the hidden word, the telephone
// number warning and the exact text sent all come from the text as it stands at the press, and the save keeps the
// same text.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { DraftStore } from '../contract';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const NEW_NAME = ['Veylan', 'Moth'].join(' ');
const PHONE = ['98', '765', '43210'].join('');
const LAST_WORDS = 'on 3 March 2026.';
const TYPED = `${NAME_A} paid ${PHONE} to ${NEW_NAME} ${LAST_WORDS}`;

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
  { id: 'p2', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
];
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties, ...over });

const mount = (store: DraftStore) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={vi.fn(async () => new Response('{}', { status: 500, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
    />,
  );

const bareFacts = () => screen.getByLabelText('Bare facts') as HTMLTextAreaElement;
const bodyOf = (rows: Map<string, DraftRecord>) => rows.get('d1')?.body as MatterBodyV1 | undefined;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('typing in the facts box and opening the preview at once', () => {
  it('shows the newest text masked, with its number warning and the hidden word, and saves it', async () => {
    const { store, rows } = fakeStore([record({ id: 'd1' }, matter())]);
    mount(store);
    await waitFor(() => expect(bareFacts()).toBeTruthy(), { timeout: 5000 });

    // A draft already typed, then the last keys one at a time with no wait at all before the press of the preview.
    const start = Math.max(0, TYPED.length - 8);
    fireEvent.change(bareFacts(), { target: { value: TYPED.slice(0, start) } });
    for (let at = start + 1; at <= TYPED.length; at += 1) {
      fireEvent.change(bareFacts(), { target: { value: TYPED.slice(0, at) } });
    }
    fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));

    const dialog = screen.getByRole('dialog');
    const sent = dialog.querySelector('[role="region"][aria-label="Masked text"]');
    expect(sent).toBeTruthy();
    const masked = sent?.textContent ?? '';
    // The exact text sent carries the last key typed.
    expect(masked).toContain(LAST_WORDS);
    // Registered names are masked, the new name is offered from the same newest text, and the phone is not shown.
    expect(masked).not.toContain('Zorvan');
    expect(masked).not.toContain('Quillfeather');
    expect(masked).not.toContain(PHONE);
    expect(within(dialog).getByRole('button', { name: `Add ${NEW_NAME} to register` })).toBeTruthy();
    // The private-number scan reads the same text: the number typed just now is masked to a token, never printed.
    expect(dialog.textContent).not.toContain(PHONE);
    expect(dialog.textContent).not.toMatch(/\d{7}/);

    // Saving is not held back: a blur flushes the newest text into the store.
    fireEvent.blur(bareFacts());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1300));
    });
    await waitFor(() => expect(bodyOf(rows)?.bareFacts).toBe(TYPED), { timeout: 5000 });
  }, 30000);
});
