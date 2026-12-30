// The rejoinder affidavit's cards: the 'came back with no text' line stands only when the preliminary submissions
// have no revision in force and a real attempt left an open question on that section; never over a drafted
// paragraph. Invented data only.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const CAME_BACK = 'The draft came back with no text. Draft it again, or change the facts it must answer.';
const NOTHING = 'Your facts hold no preliminary submissions, so there is nothing to answer in this section.';

const body = (withRevision: boolean, withQuestion: boolean): Record<string, unknown> => ({
  ...emptyMatter(),
  docTypeId: 'writ_rejoinder_affidavit',
  facts: [{ id: 'f1', text: 'Preliminary submissions paragraph 2 of the counter affidavit is wrong.',
    source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW }],
  questions: withQuestion ? [{ id: 'q1', origin: 'model', sectionId: 'rejoinder_preliminary',
    text: 'No paragraph of the preliminary submissions could be drafted.', factKey: null, status: 'open', answer: null,
    createdAt: NOW, answeredAt: null }] : [],
  sections: withRevision ? { rejoinder_preliminary: { sectionId: 'rejoinder_preliminary', status: 'approved',
    currentRev: 1, staleBecause: null, revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null,
      promptVersion: null, paragraphs: [{ id: 'p1', text: 'The preliminary submissions are wrong.', factIds: ['f1'],
        basis: 'records' }] }] } } : {},
});

const mount = async (withRevision: boolean, withQuestion: boolean): Promise<string> => {
  const { store } = fakeStore([record({ id: 'd1', docType: 'writ_rejoinder_affidavit' }, body(withRevision, withQuestion))]);
  let n = 0;
  render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
    newId={() => `id-${n += 1}`} onRelayCall={() => undefined} onClose={() => undefined} />);
  await screen.findByLabelText('Bare facts');
  await userEvent.click(screen.getByRole('tab', { name: 'Draft' }));
  await screen.findAllByRole('note');
  const text = screen.queryAllByRole('note').map((one) => one.textContent ?? '').join('\n');
  cleanup();
  return text;
};

afterEach(() => { cleanup(); });

describe('MatterWorkspace: the preliminary submissions card after a redraft came back empty', () => {
  it('says the draft came back with no text only without a revision in force, never over a drafted paragraph',
    async () => {
      expect(await mount(false, true)).toContain(CAME_BACK);
      expect(await mount(true, true)).not.toContain(CAME_BACK);
      expect(await mount(true, true)).not.toContain(NOTHING);
      expect(await mount(true, false)).not.toContain(CAME_BACK);
      expect(await mount(true, false)).not.toContain(NOTHING);
    });
});
