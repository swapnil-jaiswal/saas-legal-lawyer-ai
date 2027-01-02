// The whole workspace of a new substitution draft: a date corrected after the drafting marks the drafted sections, and
// the question before drafting again never says that nothing has changed. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const drafted = (sectionId: 'application' | 'application_affidavit'): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: 'invented-model', promptVersion: 'v1',
    paragraphs: [{ id: `${sectionId}-p1`, text: 'The second opposite party died on 3 February 2026.',
      factIds: ['date:death_date'], basis: 'records' }] }],
});
const body = (): MatterBodyV1 => ({ ...emptyMatter(), paperLayout: 2, docTypeId: 'substitution_application', bareFacts: 'x',
  parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
    { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The first invented fact.', source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW },
    { id: 'f2', text: 'An invented paper is held.', source: 'bare_facts', status: 'proposed', quote: null, createdAt: NOW }],
  docAnswers: { deceased_party: 'the second opposite party' }, dateValues: { death_date: '2026-02-03' },
  sections: { application: drafted('application'), application_affidavit: drafted('application_affidavit') },
}) as unknown as MatterBodyV1;

const settle = async (ms = 60): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const open = async (held: MatterBodyV1 = body()): Promise<void> => {
  const store = fakeStore([record({ id: 'd1', title: 'Invented draft', docType: held.docTypeId } as never, held)]);
  let n = 0;
  render(<MatterWorkspace draftId="d1" store={store.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'invented'} accountKey="s"
    fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as never} now={() => NOW}
    newId={() => `id-${String(++n)}`} onRelayCall={() => undefined} onClose={() => undefined} />);
  await screen.findByRole('heading', { level: 1, name: 'Invented draft' });
  fireEvent.click(screen.getByRole('tab', { name: 'Brief' }));
  await settle();
};
const go = async (name: RegExp): Promise<void> => {
  fireEvent.click(screen.getAllByRole('button', { name })[0] as HTMLElement);
  await settle();
};
const toDraft = async (): Promise<void> => { fireEvent.click(screen.getByRole('tab', { name: 'Draft' })); await settle(); };

afterEach(cleanup);

describe('a change after the drafting', () => {
  it('a corrected date of death marks the drafted sections', async () => {
    await open();
    await go(/question/i);
    fireEvent.change(screen.getByDisplayValue('2026-02-03'), { target: { value: '2026-02-13' } });
    await settle(900);
    expect(screen.getByDisplayValue('2026-02-13')).toBeTruthy();
    await toDraft();
    expect(document.body.textContent).toContain('an answer changed');
  });
  it('a fact confirmed after the draft: the question does not say that nothing has changed', async () => {
    await open();
    await go(/facts and dates/i);
    const confirm = [...document.querySelectorAll('button')].filter((one) => one.textContent?.trim() === 'Confirm this fact');
    expect(confirm).toHaveLength(1);
    fireEvent.click(confirm[0] as HTMLElement);
    await settle(900);
    await toDraft();
    await go(/^Draft this section/);
    expect(screen.getByRole('group', { name: /Draft it again\?/ })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Nothing has changed/);
  });
  it('sections typed by hand: the dates check names the corrected date and says that the table holds it', async () => {
    const held = body();
    for (const section of Object.values(held.sections)) {
      for (const revision of section?.revisions ?? []) {
        revision.model = null;
        revision.promptVersion = null;
      }
    }
    await open(held);
    await go(/question/i);
    fireEvent.change(screen.getByDisplayValue('2026-02-03'), { target: { value: '2026-02-13' } });
    await settle(900);
    fireEvent.click(screen.getByRole('tab', { name: /^Check/ }));
    await settle(900);
    const panel = document.getElementById('panel-check')?.textContent ?? '';
    expect(panel).toContain('A date in the table of particulars is not in the paragraphs.');
    expect(panel).not.toContain('so the file does not show it');
  });
  it('another paper: a date edit between an answer and its undoing leaves the older mark, as before', async () => {
    const held = { ...body(), docTypeId: 'condonation_application', docAnswers: {}, dateValues: { order_date: '2026-02-03' } } as unknown as MatterBodyV1;
    for (const section of Object.values(held.sections)) if (section !== undefined) section.status = 'approved';
    await open(held);
    await go(/question/i);
    const box = (): HTMLElement => screen.getByLabelText(/^Filed under \(/);
    fireEvent.change(box(), { target: { value: 'Invented words' } });
    await settle(900);
    fireEvent.change(screen.getByDisplayValue('2026-02-03'), { target: { value: '2026-02-13' } });
    await settle(900);
    fireEvent.change(box(), { target: { value: '' } });
    await settle(900);
    await toDraft();
    expect(document.body.textContent).toContain('an answer changed');
  });
});
