// Changing an answer in the Questions step marks the sections drafted with it as out of date. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { translate } from '@arzi/core/i18n';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { markForAnswers } from './answerMarks';
import { withSectionAnswer } from '../drafting/answerDelta';

vi.setConfig({ testTimeout: 20000 });
afterEach(cleanup);

const section = (sectionId: SectionId, model: string | null = 'invented-model'): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model, promptVersion: null,
    paragraphs: [{ id: `p-${sectionId}`, text: 'An invented paragraph.', factIds: [], basis: 'records' }] }] });
const SUBSTITUTION = 'substitution_application';
const QUESTION = 'Is setting aside of abatement also sought?';

const open = async (matter: Partial<MatterBodyV1>, docType?: string) => {
  const fake = fakeStore([record({ id: 'd1', title: 'Invented', ...(docType === undefined ? {} : { docType }) },
    { ...emptyMatter(), ...matter } as unknown as Record<string, unknown>)]);
  let n = 0;
  const onClose = vi.fn();
  const view = render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
    newId={() => `id-${n += 1}`} onRelayCall={() => undefined} onClose={onClose} />);
  const step = (await screen.findAllByRole('button', { name: /Questions about the case/ }, { timeout: 10_000 }))[0]!;
  if (step.getAttribute('aria-expanded') !== 'true') fireEvent.click(step);
  const stored = (): MatterBodyV1 => fake.rows.get('d1')?.body as unknown as MatterBodyV1;
  return { ...view, ...fake, stored, onClose };
};
const box = () => screen.findByRole('textbox', { name: translate('en', 'interview.topic.territorial_jurisdiction') });
const settle = async (ms = 700) => { await act(async () => { await new Promise((done) => setTimeout(done, ms)); }); };
const statuses = (m: MatterBodyV1) => Object.fromEntries(Object.entries(m.sections).map(([k, s]) => [k, s!.status]));
const DRAFTED = { facts: section('facts'), grounds: section('grounds', null), stay_application: section('stay_application') };
const MARKED = { facts: 'stale', grounds: 'approved', stay_application: 'stale' };
const CLEAN = { facts: 'approved', grounds: 'approved', stay_application: 'approved' };
const type = (node: HTMLElement, value: string) => fireEvent.change(node, { target: { value } });

describe('a changed answer and the sections drafted with it', () => {
  it('marks on leaving the box, not on every letter, and leaves a hand typed section alone', async () => {
    const { stored } = await open({ sections: DRAFTED });
    const answer = await box();
    type(answer, 'I');
    type(answer, 'In an invented town.');
    await settle(300);
    expect(statuses(stored())).toEqual(CLEAN);
    fireEvent.blur(answer);
    await waitFor(() => expect(statuses(stored())).toEqual(MARKED), { timeout: 5000 });
  });

  it('marks after a pause, and takes its own mark back when the answer is put back', async () => {
    const { stored } = await open({ sections: DRAFTED });
    const answer = await box();
    type(answer, 'In an invented town.');
    await waitFor(() => expect(statuses(stored())).toEqual(MARKED), { timeout: 5000 });
    type(answer, '');
    fireEvent.blur(answer);
    await waitFor(() => expect(stored().sections).toEqual(DRAFTED), { timeout: 5000 });
  });

  it('marks when the draft is closed at once', async () => {
    const { stored, onClose } = await open({ sections: DRAFTED });
    type(await box(), 'In an invented town.');
    fireEvent.click(screen.getByRole('button', { name: translate('en', 'workspace.close') }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(statuses(stored())).toEqual(MARKED);
  });

  it('marks when the workspace goes away with a change not yet finished', async () => {
    const { stored, unmount } = await open({ sections: DRAFTED });
    type(await box(), 'In an invented town.');
    unmount();
    await waitFor(() => expect(statuses(stored())).toEqual(MARKED), { timeout: 5000 });
  });

  it('marks for a yes/no question on leaving the step', async () => {
    const { stored } = await open({ sections: { substitution_application: section('substitution_application' as SectionId) } }, SUBSTITUTION);
    const field = (await screen.findAllByText(QUESTION)).find((node) => node.closest('fieldset') !== null)!.closest('fieldset')!;
    fireEvent.click(within(field).getByRole('radio', { name: 'Yes' }));
    // Saved a second after the step is left, sooner than the pause alone could mark and save.
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await waitFor(() => expect(Object.values(statuses(stored()))).toEqual(['stale']), { timeout: 2000 });
  });

  it('marks nothing when a draft is only opened and looked at', async () => {
    const { stored } = await open({ sections: DRAFTED });
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await settle(1800);
    expect(stored().sections).toEqual(DRAFTED);
  });
});

describe('markForAnswers', () => {
  const base = { ...emptyMatter(), sections: DRAFTED } as MatterBodyV1;
  const held = { base, before: {}, left: base };

  it('marks only the sections whose request carries the answer', () => {
    const next = { ...base, docAnswers: { filed_under: 'An invented rule' } };
    expect(statuses(markForAnswers({ ...held, left: next }, next, 'petition').body))
      .toEqual({ facts: 'approved', grounds: 'approved', stay_application: 'stale' });
  });

  it('marks every drafted section for the stay question', () => {
    const next = { ...base, stay: { ...base.stay, sought: !base.stay.sought } };
    expect(statuses(markForAnswers({ ...held, left: next }, next, 'petition').body)).toEqual(MARKED);
  });

  it('keeps the mark when something else changed since', () => {
    const changed = { ...base, reliefSought: '', interview: [{ key: 'delay' as const, answer: 'x', notApplicable: false, answeredAt: NOW }] };
    const first = markForAnswers({ ...held, left: changed }, changed, 'petition');
    const later = { ...first.body, interview: [], reliefSought: 'Invented relief.' };
    expect(statuses(markForAnswers({ base, before: first.before, left: first.body }, later, 'petition').body)).toEqual(MARKED);
  });
});

describe('an answer changed while its section was being drafted', () => {
  it('marks the arriving draft for a document type answer', () => {
    const sent = { ...emptyMatter() } as MatterBodyV1;
    const answer = { ...sent, sections: { stay_application: section('stay_application') } };
    const arrive = (current: MatterBodyV1) =>
      withSectionAnswer(current, sent, answer, 'stay_application', 'moved')!.sections.stay_application!.status;
    expect(arrive(sent)).toBe('drafted');
    expect(arrive({ ...sent, docAnswers: { filed_under: 'An invented rule' } })).toBe('stale');
  });
});
