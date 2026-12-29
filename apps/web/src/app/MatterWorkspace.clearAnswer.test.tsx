// Clearing a yes/no answer in the real workspace: the saved draft loses the key, and with no answer left no empty
// docAnswers map either; the focus goes to Yes with neither choice chosen; a section drafted with the answer goes out
// of date and choosing the same answer again gives the section back exactly. Invented data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';
import type { DraftRecord } from '@arzi/core/types';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';
import { translate } from '@arzi/core/i18n';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

vi.setConfig({ testTimeout: 20000 });
afterEach(cleanup);

const SUBSTITUTION = 'substitution_application';
const KEY = 'setting_aside_abatement';
const QUESTION = 'Is setting aside of abatement also sought?';
const clearLabel = (question: string) => `${translate('en', 'doctype.answer.clear')}: ${question}`;

const section = (sectionId: SectionId, model: string | null = 'invented-model'): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model, promptVersion: null,
    paragraphs: [{ id: `p-${sectionId}`, text: 'An invented paragraph.', factIds: [], basis: 'records' }] }] });
const DRAFTED = { facts: section('facts'), grounds: section('grounds', null), stay_application: section('stay_application') };
const statuses = (m: MatterBodyV1) => Object.fromEntries(Object.entries(m.sections).map(([k, s]) => [k, s!.status]));
const bodyOf = (row: DraftRecord | undefined): MatterBodyV1 => row?.body as unknown as MatterBodyV1;

const open = async (matter: Partial<MatterBodyV1>) => {
  const fake = fakeStore([record({ id: 'd1', title: 'Invented', docType: SUBSTITUTION },
    { ...emptyMatter(), docTypeId: SUBSTITUTION, ...matter } as unknown as Record<string, unknown>)]);
  render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
    newId={() => 'id-1'} onRelayCall={() => undefined} onClose={() => undefined} />);
  const step = (await screen.findAllByRole('button', { name: /Questions about the case/ }, { timeout: 10_000 }))[0]!;
  if (step.getAttribute('aria-expanded') !== 'true') fireEvent.click(step);
  const field = (await screen.findAllByText(QUESTION)).find((node) => node.closest('fieldset') !== null)!
    .closest('fieldset') as HTMLElement;
  const stored = (): MatterBodyV1 => bodyOf(fake.rows.get('d1'));
  return { ...fake, field, stored };
};

describe('clearing a yes/no answer in the workspace', () => {
  it('takes the key out of the saved draft and leaves no empty docAnswers behind', async () => {
    const { stored } = await open({ docAnswers: { [KEY]: true } });
    fireEvent.click(screen.getByRole('button', { name: clearLabel(QUESTION) }));
    await waitFor(() => {
      expect((stored() as unknown as Record<string, unknown>).docAnswers).toBeUndefined();
      expect(Object.hasOwn(stored() as unknown as Record<string, unknown>, 'docAnswers')).toBe(false);
    }, { timeout: 5000 });
    // The stored body reads back exactly as an untouched draft's: no answers of any kind.
    const parsed = parseMatterBody(JSON.parse(JSON.stringify(stored())) as Record<string, unknown>);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error('unreadable matter');
    expect(parsed.matter.docAnswers).toBeUndefined();
    expect(parsed.matter.docAnswers).toEqual(emptyMatter().docAnswers);
  });

  it('puts the focus on Yes with neither choice selected', async () => {
    const { field } = await open({ docAnswers: { [KEY]: true } });
    expect(within(field).getByRole('radio', { name: 'Yes' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: clearLabel(QUESTION) }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(within(field).getByRole('radio', { name: 'Yes' })).not.toBeChecked();
    expect(within(field).getByRole('radio', { name: 'No' })).not.toBeChecked();
    expect(within(field).getByRole('radio', { name: 'Yes' })).toHaveFocus();
  });

  it('marks a section drafted with the answer out of date and restores it on the same answer', async () => {
    const { stored, field } = await open({ docAnswers: { [KEY]: true }, sections: DRAFTED });
    fireEvent.click(screen.getByRole('button', { name: clearLabel(QUESTION) }));
    await waitFor(() => expect(statuses(stored()))
      .toEqual({ facts: 'stale', grounds: 'approved', stay_application: 'stale' }), { timeout: 5000 });
    fireEvent.click(within(field).getByRole('radio', { name: 'Yes' }));
    await waitFor(() => expect((stored() as unknown as Record<string, unknown>).docAnswers)
      .toEqual({ [KEY]: true }), { timeout: 5000 });
    await waitFor(() => expect(stored().sections).toEqual(DRAFTED), { timeout: 5000 });
  });
});
