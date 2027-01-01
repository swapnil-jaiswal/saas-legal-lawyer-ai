// "Draft without judgments" starts the next section's draft in the same press and opens the normal send preview
// (the "What will be sent" sheet); and a section jump after a press finds the card by the section's key in Hindi.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];

const approved = (key: string) => ({
  sectionId: key, status: 'approved' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: [], basis: 'personal_knowledge' }] }],
});

const beforeGrounds = (): MatterBodyV1 => ({
  ...emptyMatter(),
  parties,
  docTypeId: 'petition',
  bareFacts: 'The order was passed on 3 March 2026.',
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: NOW }],
  sections: { synopsis: approved('synopsis'), facts: approved('facts') } as unknown as MatterBodyV1['sections'],
});

beforeEach(() => undefined);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const renderWorkspace = async (matter: MatterBodyV1, uiLang: 'en' | 'hi' = 'en') => {
  const { store } = fakeStore([record({ id: 'd1', title: 'Invented judgments writ' }, matter)]);
  render(
    <MatterWorkspace
      draftId="d1"
      store={store}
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
      uiLang={uiLang}
    />,
  );
  await screen.findByRole('heading', { level: 1, name: 'Invented judgments writ' });
};

describe('Draft without judgments starts the draft in the same press', () => {
  it('opens the normal send preview of the Grounds', async () => {
    await renderWorkspace(beforeGrounds());
    const line = document.querySelector('.next-line') as HTMLElement;
    expect(line.textContent).toContain('Next: add the judgments you rely on, then draft the Grounds.');
    const alt = screen.getByRole('link', { name: 'Draft without judgments' });
    fireEvent.click(alt);
    expect(await screen.findByText('What will be sent')).toBeInTheDocument();
  });
});

describe('The section jump uses the section key', () => {
  it('in Hindi Read and approve lands the focus on the awaiting section heading by its key', async () => {
    const matter: MatterBodyV1 = {
      ...beforeGrounds(),
      sections: { synopsis: { ...approved('synopsis'), status: 'drafted' as const } } as unknown as MatterBodyV1['sections'],
    };
    await renderWorkspace(matter, 'hi');
    const button = document.querySelector('.next-line__go') as HTMLElement;
    fireEvent.click(button);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
    const heading = document.querySelector('#section-synopsis h2') as HTMLElement | null;
    expect(heading).not.toBeNull();
    expect(document.activeElement).toBe(heading);
  });

  it('in Hindi the line names the Hindi title and the press finds the card by its key', async () => {
    const matter: MatterBodyV1 = {
      ...beforeGrounds(),
      docTypeId: 'petition',
      sections: { synopsis: approved('synopsis') } as unknown as MatterBodyV1['sections'],
    };
    await renderWorkspace(matter, 'hi');
    const line = document.querySelector('.next-line') as HTMLElement;
    expect(line.textContent).toContain('आगे: तथ्य तैयार करें');
    const button = screen.getByRole('button', { name: 'तथ्य तैयार करें' });
    fireEvent.click(button);
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); });
    const heading = document.querySelector('#section-facts h2') as HTMLElement | null;
    expect(heading).not.toBeNull();
  });
});
