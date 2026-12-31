// Fix pass, item 3: another device's change is taken up while the advocate's cursor stands in a field and nothing is
// typed here. The screen must not move under them: the focus stays in that field and a panel they opened stays open, on
// the same tab. Everything is the app's own: its store rules, its autosave hook and its workspace.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftRecord } from '@arzi/core/types';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

// The register row shows the party and its note ("Description") is in the sheet that Edit opens.
const openParties = async (): Promise<void> => {
  const edit = await screen.findByRole('button', { name: translate('en', 'stagesix_parties.edit') });
  if (screen.queryByLabelText(translate('en', 'parties.register.description')) === null) fireEvent.click(edit);
};

const OTHER = 'device-test-2';
const tEn = (key: string): string => translate('en', key);

const party = (description: string): Party =>
  ({ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description });
const matterWith = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 =>
  ({ ...emptyMatter(), parties: [party('a teacher')], bareFacts: 'Zorvan Quillfeather was evicted.', ...over });
/** The same body, with page values of the advocate's own: an open panel whose field holds their stored number. */
const withPages = (over: Partial<MatterBodyV1> = {}, more: { leftMm?: number } = {}): Record<string, unknown> => ({
  ...matterWith(over),
  pageSettings: { kind: 'arzi-draft-page', version: 1, setId: null, setName: null, fromSet: {}, own: { topMm: 25.4, ...more } },
});

const mine = (): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, withPages());
/** The same draft, saved again on another device, with the note beside the name and the left margin changed there. */
const theirs = (): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1, [OTHER]: 1 }, revision: 2, updatedAt: '2026-12-12T11:00:00.000Z' },
    withPages({ parties: [party('a teacher in the district school')] }, { leftMm: 31 }));

// One function each, made once: a fresh `now` on every render would flush on every mount of the write effect, and the
// take-up would then be met by a write instead of by nothing typed here.
const now = (): string => NOW;
const nextId = (): string => 'id-1';
const oneToken = (): string => 'fake-id-token';
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
const nothing = (): undefined => undefined;

const view = (store: ReturnType<typeof fakeStore>['store'], storedVersions: string) => (
  <MatterWorkspace draftId="d1" store={store} storedVersions={storedVersions} deviceId={DEVICE}
    templates={[DEFAULT_TEMPLATE]} relayBaseUrl="https://relay.example.com" getIdToken={oneToken}
    accountKey="sub-0001" fetchImpl={noRequest}
    now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} />
);

afterEach(() => {
  cleanup();
});

describe('a change taken up on another device while nothing is typed here', () => {
  it('leaves the cursor in its field, the panel open and the tab where the advocate put it', async () => {
    const fake = fakeStore([mine()]);
    const { rerender } = render(view(fake.store, JSON.stringify({ [DEVICE]: 1 })));
    await openParties();
    await screen.findAllByLabelText(tEn('parties.register.description'));

    // The Export tab, and the page values panel: this draft keeps page values of its own, so the panel stands open.
    fireEvent.click(screen.getByRole('tab', { name: tEn('stagesix_header.stage.check') }));
    // The shorter check screen keeps the page settings behind this fold.
    fireEvent.click(screen.getByRole('button', { name: 'More checks and settings' }));
    const toggle = screen.getByRole('button', { name: tEn('pages_draft.summary') });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const field = screen.getByLabelText(tEn('pages_form.top')) as HTMLInputElement;
    // The cursor stands in a field that holds the advocate's stored value, with nothing typed in it now.
    field.focus();
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe('25.4');

    // The other device saved the draft meanwhile; the drafts list reports the newer record and the workspace takes it.
    fake.rows.set('d1', theirs());
    await act(async () => {
      rerender(view(fake.store, JSON.stringify(theirs().meta.versions)));
    });
    // Taken up: the left margin on the open stage is the one the other device wrote. (The register is on the Brief,
    // which is not drawn again until it is shown.)
    await waitFor(() => expect((screen.getByLabelText(tEn('pages_form.left')) as HTMLInputElement).value).toBe('31'));

    // Nothing moved under the advocate: the same field holds the cursor, the panel is still open and the tab is the
    // one they opened.
    expect(document.activeElement).toBe(field);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText(tEn('pages_form.top'))).toBe(field);
    expect(screen.getByRole('tab', { name: tEn('stagesix_header.stage.check') })).toHaveAttribute('aria-selected', 'true');

    // The Brief shows the other device's note the moment it is opened.
    fireEvent.click(screen.getByRole('tab', { name: tEn('stagesix_header.stage.brief') }));
    expect((screen.getAllByLabelText(tEn('parties.register.description'))[0] as HTMLInputElement).value)
      .toBe('a teacher in the district school');
  }, 30_000);
});
