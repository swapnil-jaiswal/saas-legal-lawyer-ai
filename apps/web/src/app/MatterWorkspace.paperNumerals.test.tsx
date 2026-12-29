// A Hindi draft that chose Devanagari numerals: the paper on the screen numbers its paragraphs, and prints a
// reference to a paragraph, in the digits the Word file prints (buildDocument applies the same rule).
import { afterEach, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

afterEach(cleanup);

const section = (sectionId: SectionDraft['sectionId'], id: string, text: string): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id, text, factIds: [], basis: 'records' }] }],
});

it.each([['devanagari', '१'], ['latin', '1']] as const)(
  'numbers the paper as the file does (%s numerals)', async (draftNumerals, first) => {
    const matter: MatterBodyV1 = { ...emptyMatter(), draftLanguage: 'hi', draftNumerals,
      sections: { facts: section('facts', 'f1', 'पहला तथ्य।'),
        grounds: section('grounds', 'g1', 'ऊपर अनुच्छेद {{para:f1}} देखें।') } };
    const fake = fakeStore([record({ id: 'd1' }, matter)]);
    render(<MatterWorkspace draftId="d1" store={fake.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
      now={() => NOW} newId={() => 'id-1'} fetchImpl={fetch} onRelayCall={() => undefined} onClose={() => undefined} />);
    const press = async (element: Element) => act(async () => {
      fireEvent.click(element);
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await press(screen.getByRole('tab', { name: 'Draft' }));
    await press(screen.getByRole('button', { name: 'Reading view' }));
    const paper = within(screen.getByRole('article', { name: 'Reading view' }));
    const facts = paper.getByRole('region', { name: 'Facts' });
    expect(facts.querySelector('.paper-sheet__para-label')?.textContent).toBe(first);
    const grounds = paper.getByRole('region', { name: 'Grounds' });
    expect(grounds.querySelector('.paper-sheet__para-text')?.textContent).toBe(`ऊपर अनुच्छेद ${first} देखें।`);
  });
