// A section left out of date by a changed fact downloads, and the notes beside the download say so. Invented data only.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const section = (id: string) => ({ sectionId: id, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `p-${id}`, text: 'The shop stands in an invented lane.', factIds: ['a1'], basis: 'records' }] }] });
const fact = (id: string, text: string) => ({ id, text, source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW });
const matter = (type: object, keys: string[]) => ({ ...emptyMatter(), ...type,
  facts: [fact('a1', 'The shop stands in an invented lane.'), fact('a2', 'A made-up fee was paid.')],
  sections: Object.fromEntries(keys.map((key) => [key, section(key)])) }) as unknown as MatterBodyV1;

// jsdom draws no layout, so it has no scrolling.
Element.prototype.scrollIntoView = () => undefined;
afterEach(cleanup);

describe('a section out of date at the download', () => {
  it.each([['petition', {}, 'facts', 'Facts'],
    ['notice', { docTypeId: 'notice_tpa_106' }, 'notice_body', 'Body of the notice']] as const)(
    'is noted on a %s, and the note goes when the section is approved', async (_name, type, key, title) => {
      const { store, rows } = fakeStore([record({ id: 'd1' }, matter(type, [key]) as unknown as Record<string, unknown>)]);
      let n = 0;
      render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
        fetchImpl={(() => { throw new Error('no request'); }) as unknown as typeof fetch} now={() => NOW}
        newId={() => `id-${n += 1}`} onRelayCall={() => undefined} onClose={() => undefined} />);
      const step = (await screen.findAllByRole('button', { name: /Check facts and dates/ }))[0]!;
      if (step.getAttribute('aria-expanded') !== 'true') await userEvent.click(step);
      const facts = await screen.findByRole('list', { name: 'Facts' });
      await userEvent.click(within(facts).getAllByRole('button', { name: 'Delete' })[0]!);
      await waitFor(() => expect((rows.get('d1')!.body as unknown as MatterBodyV1).sections[key]?.status).toBe('stale'),
        { timeout: 5000 });
      await userEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
      const sentence = await screen.findByText('This section is out of date: a fact changed.', {}, { timeout: 5000 });
      // On a petition the notes are folded behind their count on the shorter Check and download screen: open the
      // fold to read them. A document type screen keeps its notes open, with no fold.
      const fold = screen.queryByRole('button', { name: /^\d+ notes?$/ });
      if (fold !== null && fold.getAttribute('aria-expanded') === 'false') await userEvent.click(fold);
      const row = sentence.closest('li')!;
      expect(row.textContent).toContain(title);
      await userEvent.click(within(row).getByRole('button', { name: `Edit ${title}` }));
      await userEvent.click((await screen.findAllByRole('button', { name: /^Approve/ }))[0]!);
      await userEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
      await waitFor(() => expect(screen.queryByText('This section is out of date: a fact changed.')).toBeNull(),
        { timeout: 5000 });
    }, 30_000);
});
