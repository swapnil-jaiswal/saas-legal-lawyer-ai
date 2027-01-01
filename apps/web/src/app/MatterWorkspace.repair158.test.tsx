// The five points of the 1.58.0 final repair: the typed instruction kept on Revise Grounds (S6), Continue going
// through the next line's own button (M7 with the saved-step point), the blocked extraction preview (path A) and the
// next line's button while facts are being read (path B). Invented names and data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import type { NextStep } from '@arzi/core/nextStep';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
];

const approved = (key: string, text = 'Invented paragraph.') => ({
  sectionId: key, status: 'approved' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${key}-1`, text, factIds: [], basis: 'personal_knowledge' }] }],
});

const JUDGMENT = 'Invented Board v. Invented Clerk';

const groundsMatter = (): MatterBodyV1 => ({
  ...emptyMatter(),
  parties,
  docTypeId: 'petition',
  bareFacts: 'The order was passed on 3 March 2026.',
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: NOW }],
  authorities: [{
    authority: { id: 'a1', ikDocId: '4242', title: JUDGMENT, citation: '(2001) 1 INV 1', court: 'Invented High Court',
      date: '2001-01-01', fetchedAt: NOW },
    source: 'search', addedAt: NOW, passages: [{ id: 'ps1', start: 0, end: 10, sha256: 'hash' }],
  }],
  sections: { synopsis: approved('synopsis'), facts: approved('facts'),
    grounds: approved('grounds', 'The order is void for want of notice.') } as unknown as MatterBodyV1['sections'],
} as unknown as MatterBodyV1);

const typedMatter = (): MatterBodyV1 => ({
  ...emptyMatter(),
  parties,
  docTypeId: 'petition',
  bareFacts: 'The order was passed on 3 March 2026.',
  facts: [],
});

const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;

type Extra = Partial<ComponentProps<typeof MatterWorkspace>>;

const renderDraft = (matter: MatterBodyV1, extra: Extra = {}) => {
  const { store } = fakeStore([record({ id: 'd1', title: 'Invented repair writ' }, matter)]);
  return render(
    <MatterWorkspace
      draftId="d1"
      store={store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={noFetch}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
      {...extra}
    />,
  );
};

const stepOf = (over: Partial<NextStep>): NextStep => ({
  place: 'send', stage: 'draft', focus: 'send', count: 1, key: 'next_step.before_send', params: {}, button: null, ...over,
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('S6: Revise Grounds keeps the typed instruction and adds the sentence after it', () => {
  it('English: typed words stay, the sentence follows once, in the box and in the sheet', async () => {
    renderDraft(groundsMatter());
    await screen.findByRole('heading', { level: 1, name: 'Invented repair writ' });
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    const box = within(await screen.findByRole('region', { name: 'Grounds' }))
      .getByRole('textbox', { name: 'Tell Arzi what to change' }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'Make the grounds shorter.' } });

    const sentence = `Use the marked passage from ${JUDGMENT}.`;
    const both = `Make the grounds shorter. ${sentence}`;
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Revise Grounds' })); });
    expect(box.value).toBe(both);
    const sheet = await screen.findByText('What will be sent');
    const dialog = sheet.closest('[role="dialog"]') ?? document.body;
    expect(dialog.textContent).toContain(both);

    // A second press never adds the same sentence twice.
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Revise Grounds' })); });
    expect(box.value).toBe(both);
    expect((document.body.textContent?.match(/Use the marked passage from/g) ?? []).length).toBeGreaterThanOrEqual(1);
    const after = screen.getByText('What will be sent').closest('[role="dialog"]') ?? document.body;
    expect((after.textContent?.match(new RegExp(sentence.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) ?? []).length).toBe(1);
  });

  it('English neighbour: with an empty box the sentence stands alone', async () => {
    renderDraft(groundsMatter());
    await screen.findByRole('heading', { level: 1, name: 'Invented repair writ' });
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    const box = within(await screen.findByRole('region', { name: 'Grounds' }))
      .getByRole('textbox', { name: 'Tell Arzi what to change' }) as HTMLTextAreaElement;
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Revise Grounds' })); });
    expect(box.value).toBe(`Use the marked passage from ${JUDGMENT}.`);
  });

  it('Hindi: the Hindi sentence follows the typed words', async () => {
    renderDraft(groundsMatter(), { uiLang: 'hi' });
    await screen.findByRole('heading', { level: 1, name: 'Invented repair writ' });
    fireEvent.click(screen.getByRole('tab', { name: 'मसौदा' }));
    const box = within(await screen.findByRole('region', { name: 'आधार' }))
      .getByRole('textbox', { name: 'बताएँ कि क्या बदलना है' }) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'आधार छोटे करें।' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'आधार फिर से तैयार करें' })); });
    expect(box.value).toBe(`आधार छोटे करें। ${JUDGMENT} के चिह्नित अंश का उपयोग करें।`);
  });
});

describe('M7: Continue goes through the next line\'s own button and starts no request', () => {
  it('authorities opens the Authorities stage, not Draft', async () => {
    renderDraft(groundsMatter(), { goStep: { nonce: 1,
      step: stepOf({ place: 'authorities', stage: 'draft', focus: 'authorities', key: 'next_step.go_authorities',
        button: 'next_step.go_authorities' }) } });
    await screen.findByRole('heading', { level: 1, name: 'Invented repair writ' });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.getByRole('tab', { name: 'Authorities' }).getAttribute('aria-selected')).toBe('true');
  });

  it('typed words not yet sent open the extraction sheet and send nothing', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
    renderDraft(typedMatter(), { fetchImpl, goStep: { nonce: 1, step: stepOf({ button: null }) } });
    await screen.findByRole('heading', { level: 1, name: 'Invented repair writ' });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('region', { name: 'Masked text' })).toBeTruthy();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('revise grounds opens the send sheet with the sentence and sends nothing', async () => {
    const fetchImpl = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
    renderDraft(groundsMatter(), { fetchImpl, goStep: { nonce: 1,
      step: stepOf({ place: 'revise_grounds', stage: 'draft', focus: 'Grounds', key: 'next_step.marked_passage',
        button: 'next_step.btn_revise_grounds' }) } });
    await screen.findByRole('heading', { level: 1, name: 'Invented repair writ' });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.getByText('What will be sent')).toBeInTheDocument();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('path A: the extraction sheet shows the block and Confirm and send waits', () => {
  it('English: Confirm and send is disabled and described by the note', async () => {
    renderDraft(typedMatter(), { caseRegisterOn: true });
    await screen.findByRole('heading', { level: 1, name: 'Invented repair writ' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' })); });
    const dialog = screen.getByRole('dialog');
    const note = within(dialog).getByRole('alert');
    expect(note.id).not.toBe('');
    const confirm = within(dialog).getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect((confirm.getAttribute('aria-describedby') ?? '').split(/\s+/)).toContain(note.id);
  });

  it('neighbour: with the register off Confirm and send stays enabled', async () => {
    renderDraft(typedMatter());
    await screen.findByRole('heading', { level: 1, name: 'Invented repair writ' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' })); });
    const dialog = screen.getByRole('dialog');
    expect((within(dialog).getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('path B: the next line\'s Check what will be sent waits while facts are being read', () => {
  it('is disabled while the facts are being read and enabled again when the read ends', async () => {
    let release: (value: Response) => void = () => undefined;
    const held = new Promise<Response>((resolve) => { release = resolve; });
    const fetchImpl = vi.fn(async () => held) as unknown as typeof fetch;
    renderDraft(typedMatter(), { fetchImpl });
    await screen.findByRole('heading', { level: 1, name: 'Invented repair writ' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' })); });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
      await new Promise((r) => setTimeout(r, 20));
    });
    const nextButton = document.querySelector('.next-line__go') as HTMLButtonElement;
    expect(nextButton.textContent).toBe('Check what will be sent');
    expect(nextButton.disabled).toBe(true);
    await act(async () => {
      release(new Response('{}', { status: 500 }));
      await new Promise((r) => setTimeout(r, 30));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect((document.querySelector('.next-line__go') as HTMLButtonElement).disabled).toBe(false);
  });
});
