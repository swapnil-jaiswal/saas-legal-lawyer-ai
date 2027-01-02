// Probes for the first-hour Overview and party role status.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { stepStatusOf } from '../features/entry/stepStatus';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const ZORVAN = ['Zorvan', 'Quillfeather'].join(' ');
const MIREL = ['Mirel', 'Tandakar'].join(' ');

const parties = (roleChosen?: false): Party[] => [
  { id: 'p1', role: 'petitioner', order: 1, name: ZORVAN, aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: MIREL, aliases: [], description: '',
    ...(roleChosen === undefined ? {} : { roleChosen }) },
];

const answered = (): MatterBodyV1['interview'] => ([
  { key: 'territorial_jurisdiction', answer: 'Invented answer one', notApplicable: false, answeredAt: NOW },
]);

const caseDetails = (): NonNullable<MatterBodyV1['caseDetails']> => ({
  court: 'Invented District Court',
  bench: 'Invented Bench',
  caseNumber: 'Invented Case 12 of 2026',
  advocateName: 'Advocate Example',
  advocateEnrolment: 'Invented Enrolment 4 of 2020',
  counselFor: 'Petitioner',
  deponent: ZORVAN,
  place: 'Invented Town',
  date: '2026-12-01',
});

const beforeFacts = (): MatterBodyV1 => ({
  ...emptyMatter(),
  bareFacts: 'The order was passed on 3 March 2026.',
  parties: parties(),
  interview: answered(),
  caseDetails: caseDetails(),
  docTypeId: 'petition',
});

const withFacts = (): MatterBodyV1 => ({
  ...beforeFacts(),
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: NOW }],
});

const WIDE_MATCH_MEDIA = ((query: string): MediaQueryList => ({
  matches: true, media: query, onchange: null,
  addListener: () => {}, removeListener: () => {},
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => false,
} as unknown as MediaQueryList)) as typeof window.matchMedia;

let restoreMatchMedia: (() => void) | null = null;
const atWide = (): void => {
  const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: WIDE_MATCH_MEDIA });
  restoreMatchMedia = () => {
    if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
    else Object.defineProperty(window, 'matchMedia', own);
  };
};

const renderDraft = (body: MatterBodyV1) => {
  const store = fakeStore([record({ id: 'd1', title: 'Invented overview writ' }, body)]).store;
  return render(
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
    />,
  );
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  restoreMatchMedia?.();
  restoreMatchMedia = null;
});

const tick = async (ms = 0) => {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
};

describe('Overview Continue check probes', () => {
  it('asks for both sides first while parties are still empty', async () => {
    atWide();
    renderDraft({ ...beforeFacts(), parties: [], interview: [], caseDetails: undefined });
    await tick(20);
    expect(document.querySelector('.next-line__text')?.textContent)
      .toBe('Add both sides first, so that their names are hidden before anything is sent.');
    expect(screen.getByRole('button', { name: 'Add parties' })).toBeInTheDocument();
  });

  it('offers the first send step when every needed step is done and an annexure exists, never the annexure', async () => {
    atWide();
    renderDraft({ ...withFacts(), annexures: [{ id: 'a1', label: 'Invented annexure', description: '', date: null,
      attached: false, scanned: false }] });
    await tick(20);
    const next = document.querySelector('.next-line__text');
    expect(next?.textContent).toBe('Check exactly what the AI will receive, including any names still visible.');
    expect(next?.textContent).not.toMatch(/Annexures|Hearing diary/);
  });

  it('does not say facts are drafted when there are no facts', async () => {
    atWide();
    renderDraft(beforeFacts());
    await tick(20);
    expect(document.querySelector('.next-line__text')?.textContent).toBe('Check exactly what the AI will receive, including any names still visible.');
    expect(document.querySelector('.next-line button')?.textContent).toBe('Check what will be sent');
    expect(screen.queryByText(/Facts drafted/)).not.toBeInTheDocument();
  });

  it('early Check: the line is the only filled button, the panel Download is plain', async () => {
    atWide();
    renderDraft(withFacts());
    await tick(20);
    await act(async () => { screen.getByRole('tab', { name: 'Check and download' }).click(); });
    await tick(20);
    const panel = document.getElementById('panel-check') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel.querySelectorAll('.btn-primary')).toHaveLength(0);
    expect(document.querySelectorAll('.next-line .btn-primary')).toHaveLength(1);
    expect(panel.querySelector('.next-line')).toBeNull();
  });

  it('names the party role refusal when a party role is still unchosen', () => {
    const body = { ...beforeFacts(), parties: parties(false) };
    expect(stepStatusOf('parties', body, { diaryCount: 0 })).toEqual({
      kind: 'attention', messageKey: 'design_k3.status.parties_need_role',
    });
  });

  it('says facts need checking when facts are present but not all confirmed', () => {
    const body = { ...withFacts(), facts: [{ id: 'f1', text: 'Invented fact', source: 'bare_facts' as const,
      status: 'proposed' as const, quote: null, createdAt: NOW }] };
    expect(stepStatusOf('facts', body, { diaryCount: 0 })).toEqual({
      kind: 'attention', messageKey: 'stagesix_brief.status.facts_need_check',
    });
  });

  it('offers the unconfirmed fact for a check and the facts step says facts await review', async () => {
    atWide();
    const drawnFacts = { sectionId: 'facts' as const, status: 'drafted' as const, currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'p1', text: 'Invented paragraph.', factIds: [], basis: 'records' as const }] }] };
    const body = { ...beforeFacts(), sections: { facts: drawnFacts }, facts: [{ id: 'f1', text: 'Invented fact',
      source: 'bare_facts' as const, status: 'proposed' as const, quote: null, createdAt: NOW }] };
    renderDraft(body);
    await tick(20);
    expect(document.querySelector('.next-line__text')?.textContent)
      .toBe('Confirm at least one fact in the "Check facts and dates" step.');
    expect(screen.getByRole('button', { name: 'Check facts and dates' })).toBeInTheDocument();
    expect(stepStatusOf('facts', body, { diaryCount: 0 })).toEqual({
      kind: 'attention', messageKey: 'stagesix_brief.status.facts_need_check',
    });
  });
});
