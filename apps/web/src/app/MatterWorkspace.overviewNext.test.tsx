// Overview's one button names the next step a draft still needs, never an optional one.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];
const factsSection = {
  sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'The order was passed on 3 March 2026.', factIds: [], basis: 'records' as const }] }],
};
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 =>
  ({ ...emptyMatter(), parties, sections: { facts: factsSection }, ...over });

const mount = (body: MatterBodyV1) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={fakeStore([record({ id: 'd1', title: 'Invented flow writ' }, body)]).store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
    />,
  );

afterEach(() => {
  cleanup();
});

// Everything Overview asks for before the facts is given; there is no annexure and no hearing, both "Optional".
const ready = (status: 'proposed' | 'confirmed'): MatterBodyV1 => matter({
  bareFacts: 'The petitioner was transferred without a hearing.',
  interview: [{ key: 'delay', answer: 'No delay.', notApplicable: false, answeredAt: NOW }],
  caseDetails: {
    court: 'Allahabad High Court', bench: 'Lucknow Bench', caseNumber: 'W.P. 1 of 2026',
    advocateName: 'Advocate Example', advocateEnrolment: 'UP/1234/2020', counselFor: 'Petitioner',
    deponent: 'Petitioner', place: 'Lucknow', date: '10 February 2027',
  },
  facts: [{ id: 'f1', text: 'The order was passed.', source: 'bare_facts', status, quote: null, createdAt: NOW }],
});

const nextLine = async (body: MatterBodyV1): Promise<{ line: string; button: HTMLElement }> => {
  mount(body);
  await screen.findByRole('heading', { level: 1, name: 'Invented flow writ' });
  const line = document.querySelector('.next-line__text')?.textContent ?? '';
  const button = document.querySelector('.next-line button') as HTMLElement;
  return { line, button };
};

describe('The one next step, with no annexure and no hearing', () => {
  it('offers the facts that wait for a check, not the optional Annexures', async () => {
    const { line, button } = await nextLine(ready('proposed'));
    expect(line).toBe('Confirm at least one fact in the "Check facts and dates" step.');
    expect(button.textContent).toBe('Check facts and dates');
    expect(document.querySelector('.draft-overview .btn-primary')).toBeNull();
  });

  it('offers the next section to draft once every needed step is done', async () => {
    const { line, button } = await nextLine({
      ...ready('confirmed'), sections: { facts: { ...factsSection, status: 'approved' as const } } });
    // Synopsis does not cite judgments (only Grounds does), so the line simply offers the next section to draft.
    expect(line).toBe('Next: draft the Synopsis');
    expect(button.textContent).toBe('Draft the Synopsis');
    expect(screen.queryByRole('link', { name: 'Draft without judgments' })).toBeNull();
    expect(line).not.toMatch(/Annexures|Hearing diary/);
  });

  it('offers to read and approve a drafted section before the next one', async () => {
    const { line, button } = await nextLine({ ...ready('confirmed'), sections: { facts: factsSection } });
    expect(line).toBe('Read this section, then approve it or ask for changes.');
    expect(button.textContent).toBe('Read and approve');
  });

  it('does not say facts were drafted when the draft holds none', async () => {
    const { line } = await nextLine({ ...ready('confirmed'), facts: [] });
    expect(line.length).toBeGreaterThan(0);
    expect(line).not.toMatch(/Annexures|Hearing diary/);
    expect(screen.queryByText('Facts drafted · Awaiting review')).toBeNull();
  });
});

describe('The overview says when the facts wait to be checked', () => {
  it('shows the facts-waiting line while the facts step is the next one still needed', async () => {
    mount(ready('proposed'));
    await screen.findByRole('heading', { level: 1, name: 'Invented flow writ' });
    expect(screen.getByText('Facts drafted · Awaiting review')).toBeInTheDocument();
  });

  it('leaves the line out once the facts are confirmed and the next needed step is past facts', async () => {
    mount(ready('confirmed'));
    await screen.findByRole('heading', { level: 1, name: 'Invented flow writ' });
    expect(screen.queryByText('Facts drafted · Awaiting review')).toBeNull();
  });
});
