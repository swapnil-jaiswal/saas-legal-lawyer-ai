// F152B point 4: after a change of the court made on another device is taken up, the draft list's court must be the
// one taken up. The fields the app patches beside the body (patchMeta, metaWanted) belong to this editor's own saves,
// so a record taken up from another editor is never patched back to the value of the older render.
// The hook, the store rules and the workspace are the real ones; only the drafts list is stood in for, by the
// `storedVersions` value it passes. Invented drafts and invented courts only.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftRecord } from '@arzi/core/types';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const OTHER = 'device-test-2';
const tEn = (key: string): string => translate('en', key);
const COURT = tEn('parties.case.court');

// One function each, made once: a new `now` or `newId` on every render would build new callbacks and flush on every
// mount of the write effect, which is not what an app does.
const now = (): string => NOW;
const nextId = (): string => 'id-1';
const oneToken = (): string => 'fake-id-token';
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
const nothing = (): undefined => undefined;

const party = (description: string): Party =>
  ({ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description });

/** The draft's own court, as typed here, in the body and in the fields beside it. */
const HERE = 'Circuit Court of Ranipur';
/** The court the other device typed, with the same words beside it. */
const THERE = 'Circuit Court of Sonapur';

const bodyWith = (court: string): Record<string, unknown> =>
  ({ ...emptyMatter(), parties: [party('a teacher')], caseDetails: { court } }) as unknown as Record<string, unknown>;

const mine = (): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1, court: HERE }, bodyWith(HERE));
/** The same draft, saved again on another device, with the court changed there and the words untouched. */
const theirs = (): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1, [OTHER]: 1 }, revision: 2, court: THERE,
    updatedAt: '2026-12-12T11:00:00.000Z' }, bodyWith(THERE));

const view = (store: ReturnType<typeof fakeStore>['store'], storedVersions: string) => (
  <MatterWorkspace draftId="d1" store={store} storedVersions={storedVersions} deviceId={DEVICE}
    templates={[DEFAULT_TEMPLATE]} relayBaseUrl="https://relay.example.com" getIdToken={oneToken}
    accountKey="sub-0001" fetchImpl={noRequest}
    now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />
);

afterEach(() => {
  cleanup();
});

describe('a court changed on another device', () => {
  it('is taken up, and the value of the older render is never written back over it', async () => {
    const fake = fakeStore([mine()]);
    const { rerender } = render(view(fake.store, JSON.stringify({ [DEVICE]: 1 })));
    // The court is filled, so the card shows it as a line with Change; Change opens the box holding its value.
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }));
    const field = (await screen.findByLabelText(COURT)) as HTMLInputElement;
    expect(field.value).toBe(HERE);

    // The other device changed the court and saved; the drafts list reports the newer record.
    fake.rows.set('d1', theirs());
    await act(async () => {
      rerender(view(fake.store, JSON.stringify(theirs().meta.versions)));
    });

    // Taken up: the advocate sees the court the other device typed.
    await waitFor(() => expect((screen.getByLabelText(COURT) as HTMLInputElement).value).toBe(THERE));
    // The taken-up value wins in the store too, and nothing was written to bring the old one back.
    expect(fake.rows.get('d1')?.meta.court).toBe(THERE);
    expect(JSON.stringify(fake.rows.get('d1')?.meta.versions)).toBe(JSON.stringify(theirs().meta.versions));
    expect(fake.store.replaceIf).not.toHaveBeenCalled();
    expect(await fake.store.all()).toHaveLength(1);
  }, 30_000);
});
