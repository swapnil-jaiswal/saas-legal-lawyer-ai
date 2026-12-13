// Fix pass, item 2: the line a draft changed on another device says is a catalogue line like the other autosave lines,
// so it is read in Hindi too. The hook still holds its words in English; the screen shows them through the catalogue,
// and this test reads the line as the screen draws it.
import { act, cleanup, render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { translate } from '@arzi/core/i18n';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { DraftRecord } from '@arzi/core/types';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { AUTOSAVE_ELSEWHERE } from './useMatterAutosave';

const OTHER = 'device-test-2';

const party = (description: string): Party =>
  ({ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description });
const matterWith = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 =>
  ({ ...emptyMatter(), parties: [party('a teacher')], bareFacts: 'Zorvan Quillfeather was evicted.', ...over });

const mine = (): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1 }, revision: 1 }, matterWith() as unknown as Record<string, unknown>);
/** The same draft, saved again on another device, with the note beside the name changed there. */
const theirs = (): DraftRecord =>
  record({ id: 'd1', versions: { [DEVICE]: 1, [OTHER]: 1 }, revision: 2, updatedAt: '2026-12-12T11:00:00.000Z' },
    matterWith({ parties: [party('a teacher in the district school')] }) as unknown as Record<string, unknown>);

// One function each, made once: a new `now` or `getIdToken` on every render would build a new write callback and flush
// on every mount of the effect, which is not what an app does and would write words before the take-up is checked.
const now = (): string => NOW;
const nextId = (): string => 'id-1';
const oneToken = (): string => 'fake-id-token';
const noRequest = (() => { throw new Error('no request in this test'); }) as unknown as typeof fetch;
const nothing = (): undefined => undefined;

const view = (store: ReturnType<typeof fakeStore>['store'], storedVersions: string) => (
  <MatterWorkspace draftId="d1" store={store} storedVersions={storedVersions} deviceId={DEVICE}
    templates={[DEFAULT_TEMPLATE]} relayBaseUrl="https://relay.example.com" getIdToken={oneToken}
    accountKey="sub-0001" fetchImpl={noRequest}
    now={now} newId={nextId} onRelayCall={nothing} onClose={nothing} uiLang="hi" />
);

afterEach(() => {
  cleanup();
});

describe('the autosave line about a change on another device', () => {
  it('is one catalogue line, the same English the hook holds and a Hindi line beside it', () => {
    const english = translate('en', 'workspace.msg.autosave_elsewhere');
    const hindi = translate('hi', 'workspace.msg.autosave_elsewhere');
    // The hook's own words are the English of the catalogue line, so the screen can show the line in either language.
    expect(english).toBe(AUTOSAVE_ELSEWHERE);
    expect(hindi).toMatch(/[\u0900-\u097F]/);
    expect(hindi).not.toBe(english);
    // Plain Hindi, with no dash of any kind in it, as every line of the catalogue is written.
    expect(hindi).not.toMatch(/[-\u2010\u2011\u2012\u2013\u2014]/);
  });

  it('reads in Hindi on the screen when a change on another device meets words still waiting to be saved', async () => {
    const fake = fakeStore([mine()]);
    const { rerender } = render(view(fake.store, JSON.stringify({ [DEVICE]: 1 })));
    // The Entry tab is drawn with the advocate's own text in it.
    const box = (await screen.findAllByRole('textbox') as HTMLTextAreaElement[])
      .find((one) => one.value === 'Zorvan Quillfeather was evicted.');
    expect(box, 'the bare facts box is on the Entry tab').toBeTruthy();
    // The look the workspace takes as it opens settles first, so the only words waiting below are the ones typed here.
    await act(async () => {
      await new Promise((done) => setTimeout(done, 30));
    });
    // A word is typed here, so a write is waiting and nothing may be taken up yet.
    fireEvent.change(box as HTMLTextAreaElement, { target: { value: 'Zorvan Quillfeather was evicted in winter.' } });
    expect((box as HTMLTextAreaElement).value).toBe('Zorvan Quillfeather was evicted in winter.');

    // The other device saved the draft meanwhile, and the drafts list reports the newer record.
    fake.rows.set('d1', theirs());
    await act(async () => {
      rerender(view(fake.store, JSON.stringify(theirs().meta.versions)));
    });

    // The screen says the draft moved on, in Hindi, and the words typed here are still on screen word for word.
    const line = translate('hi', 'workspace.msg.autosave_elsewhere');
    const alert = await screen.findByText(line);
    expect(alert.textContent).toBe(line);
    expect(screen.queryByText(AUTOSAVE_ELSEWHERE)).toBeNull();
    expect((screen.getByDisplayValue('Zorvan Quillfeather was evicted in winter.') as HTMLTextAreaElement).value)
      .toBe('Zorvan Quillfeather was evicted in winter.');
  }, 30_000);
});
