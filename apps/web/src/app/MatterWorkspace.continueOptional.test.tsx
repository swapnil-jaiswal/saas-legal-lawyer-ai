// The Overview's one Continue button offers the next needed step, not an optional step that is simply empty.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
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
  deponent: 'Zorvan Quillfeather',
  place: 'Invented Town',
  date: '2026-12-01',
});

// Order, parties, questions and court all done; annexures and diary left empty.
const matterBeforeFacts = (): MatterBodyV1 => ({
  ...emptyMatter(),
  bareFacts: 'The order was passed on 3 March 2026.',
  parties,
  interview: answered(),
  caseDetails: caseDetails(),
  docTypeId: 'petition',
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'proposed',
    quote: null, createdAt: NOW }],
});

const matterWithFacts = (): MatterBodyV1 => ({
  ...matterBeforeFacts(),
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: NOW }],
});

const getIdToken = (): string => 'fake-id-token';
const noRelayCall = (): void => undefined;
const newId = (): string => 'id-1';
const now = (): string => NOW;
const noFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
const templates = [DEFAULT_TEMPLATE];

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
      templates={templates}
      relayBaseUrl="https://relay.example.com"
      getIdToken={getIdToken}
      accountKey="sub-0001"
      fetchImpl={noFetch}
      now={now}
      newId={newId}
      onRelayCall={noRelayCall}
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

describe('The one next step skips the optional steps', () => {
  it('offers the facts that wait for a check, not the optional annexures', async () => {
    atWide();
    renderDraft(matterBeforeFacts());
    await tick(20);
    // The one next step is the header's next line (gf77 point 3): the overview has no Continue button of its own.
    expect(document.querySelector('.next-line__text')?.textContent)
      .toBe('Check exactly what the AI will receive, including any names still visible.');
    expect(screen.getByRole('button', { name: 'Review before sending' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^(Continue|Next:.*(Annexures|Hearing diary))/ })).not.toBeInTheDocument();
  });

  it('offers the next section to draft when every needed step is done, never the optional annexures', async () => {
    atWide();
    renderDraft(matterWithFacts());
    await tick(20);
    const next = document.querySelector('.next-line__text');
    expect(next?.textContent).toBe('Check exactly what the AI will receive, including any names still visible.');
    expect(next?.textContent).not.toMatch(/Annexures|Hearing diary/);
  });
});
