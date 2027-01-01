// Stage 6 flow (item 7 of the wiring brief): the joined screens on the real MatterWorkspace.
//   - a draft opens on Overview, the first step of Brief;
//   - a paragraph's typed text survives Draft -> Authorities -> Draft;
//   - leaving with an unfinished edit asks first, and Close asks before closing;
//   - a blank party (a row with no name) still lets the advocate check what will be sent, with the Add a party line shown until a name is typed;
//   - "Check what will be sent" opens the sheet, and nothing is sent before "Confirm and send".
// Everything is the real joined workspace; only the store, the clock and the relay's fetch are fakes.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

let idn = 0;
const mount = (o: { body?: MatterBodyV1; fetchImpl?: typeof fetch; onClose?: () => void } = {}) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={fakeStore([record({ id: 'd1', title: 'Invented flow writ' }, o.body ?? matter())]).store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={o.fetchImpl ?? (vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch)}
      now={() => NOW}
      newId={() => `id-${++idn}`}
      onRelayCall={() => undefined}
      onClose={o.onClose ?? (() => undefined)}
    />,
  );

/** The unit tests' matchMedia answers every query false (a phone); this makes it answer true for a laptop screen. */
const wideLists = new Map<string, MediaQueryList>();
const WIDE_MATCH_MEDIA = ((query: string): MediaQueryList => {
  const seen = wideLists.get(query);
  if (seen !== undefined) return seen;
  const list = {
    matches: true,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
  wideLists.set(query, list);
  return list;
}) as typeof window.matchMedia;

const asWide = () => {
  const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: WIDE_MATCH_MEDIA });
  return () => {
    if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
    else Object.defineProperty(window, 'matchMedia', own);
  };
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('stage 6 flow: a draft opens on Overview', () => {
  it('shows the Overview pane first, with the title and the one next action', async () => {
    const restore = asWide();
    try {
      mount({ body: matter({ bareFacts: '' }) });
      await screen.findByRole('heading', { level: 1, name: 'Invented flow writ' });
      // On the wide layout one step pane shows at a time, and the first one is Overview.
      const shown = [...document.querySelectorAll('.entry-steps__pane')].filter((el) => !(el as HTMLElement).hidden);
      expect(shown.map((el) => el.id)).toEqual(['step-overview']);
      expect(screen.getByRole('heading', { level: 2, name: 'Overview' })).toBeTruthy();
      expect(screen.getByRole('tab', { name: 'Brief' }).getAttribute('aria-selected')).toBe('true');
      // The cause title is named by the header alone (final polish). The one filled next action is the header's
      // next line; the Overview pane itself holds no filled button.
      const pane = document.getElementById('step-overview') as HTMLElement;
      expect(within(pane).queryByRole('heading', { name: 'Invented flow writ' })).toBeNull();
      expect(pane.querySelectorAll('.btn-primary')).toHaveLength(0);
      const next = document.querySelector('.next-line .btn-primary') as HTMLElement | null;
      expect(next?.textContent).toBe('Start your first draft');
    } finally {
      restore();
    }
  });
});

describe('stage 6 flow: typed paragraph text across stages', () => {
  it('keeps the typed paragraph when the advocate leaves Draft for Authorities and comes back', async () => {
    mount();
    await screen.findByRole('heading', { level: 1, name: 'Invented flow writ' });
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    const card = () => screen.getByRole('region', { name: 'Facts' });
    fireEvent.click(within(card()).getByRole('button', { name: 'Edit' }));
    const box = screen.getByLabelText('Paragraph text') as HTMLTextAreaElement;
    expect(box.value).toBe('The order was passed on 3 March 2026.');
    fireEvent.change(box, { target: { value: 'Typed in Draft, kept across stages.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(within(card()).getByText('Typed in Draft, kept across stages.')).toBeTruthy());

    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
    });
    expect(screen.getByRole('tab', { name: 'Authorities' }).getAttribute('aria-selected')).toBe('true');
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    });
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
    expect(within(card()).getByText('Typed in Draft, kept across stages.')).toBeTruthy();
    expect(within(card()).getByText('Edited by you')).toBeTruthy();
  });
});

describe('stage 6 flow: the unsaved choice on Close', () => {
  it('shows the choice instead of closing, keeps the words on Keep editing, and closes on Discard changes', async () => {
    const onClose = vi.fn();
    mount({ onClose });
    await screen.findByRole('heading', { level: 1, name: 'Invented flow writ' });
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    fireEvent.click(within(screen.getByRole('region', { name: 'Facts' })).getByRole('button', { name: 'Edit' }));
    const box = screen.getByLabelText('Paragraph text') as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'An unfinished paragraph edit.' } });

    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    const choice = screen.getByRole('group', { name: 'You have an unfinished edit.' });
    expect(choice).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();

    // Keep editing: the choice goes, the draft stays open and the typed words are still in the box.
    fireEvent.click(within(choice).getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('group', { name: 'You have an unfinished edit.' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Paragraph text') as HTMLTextAreaElement).value).toBe('An unfinished paragraph edit.');

    // Close again, then Discard changes: the edit is dropped and the draft closes.
    fireEvent.click(screen.getByRole('button', { name: 'Back to drafts' }));
    const again = screen.getByRole('group', { name: 'You have an unfinished edit.' });
    await act(async () => {
      fireEvent.click(within(again).getByRole('button', { name: 'Discard changes' }));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe('stage 6 flow: a blank party offers Add a party without holding the check', () => {
  it('keeps the check enabled for a party row with no name, shows the Add a party line, and hides it once a name is typed', async () => {
    const blank: Party = { id: 'p1', role: 'petitioner', order: 1, name: '   ', aliases: [], description: '' };
    mount({ body: matter({ parties: [blank], bareFacts: 'The order was passed on 3 March 2026.' }) });
    await screen.findByRole('heading', { level: 1, name: 'Invented flow writ' });
    const review = () => screen.getByRole('button', { name: 'Check what will be sent' }) as HTMLButtonElement;
    // A missing party is a step later in the rail, so it never holds the check; the info line offers Add a party.
    expect(review().disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Add a party' })).toBeTruthy();
    expect(screen.getByText(/add at least one party to the register/i)).toBeTruthy();

    // The register row's Edit opens the sheet with the party's Name box.
    const register = document.getElementById('party-register') as HTMLElement;
    fireEvent.click(within(register).getByRole('button', { name: 'Edit' }));
    const name = screen.getByLabelText('Name', { exact: true }) as HTMLInputElement;
    fireEvent.change(name, { target: { value: NAME_A } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    expect(review().disabled).toBe(false);
    expect(screen.queryByRole('button', { name: 'Add a party' })).toBeNull();
  });
});

describe('stage 6 flow: the preview sheet sends nothing before Confirm and send', () => {
  const previewFetch = () => {
    const calls: { url: string; body: string }[] = [];
    const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, body: typeof init?.body === 'string' ? init.body : '' });
      const req = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as { requestId: string };
      return new Response(JSON.stringify({ task: 'extract', requestId: req.requestId, truncated: false,
        usage: { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 },
        drafts: { used: 1, limit: 10, remaining: 9 },
        output: { facts: [], chronology: [], questions: [] } }),
      { status: 200, headers: { 'content-type': 'application/json' } });
    });
    return { impl: impl as unknown as typeof fetch, calls };
  };

  it('opens the sheet on Check what will be sent and sends nothing until Confirm and send', async () => {
    const f = previewFetch();
    mount({ body: matter({ bareFacts: 'The order was passed on 3 March 2026.' }), fetchImpl: f.impl });
    await screen.findByRole('heading', { level: 1, name: 'Invented flow writ' });
    expect(screen.queryByRole('dialog')).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    });
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('region', { name: 'Masked text' })).toBeTruthy();
    expect(f.calls.filter((c) => c.url.includes('/v1/model'))).toHaveLength(0);

    // Cancel closes the sheet and sends nothing either.
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(f.calls).toHaveLength(0);

    // Opened again, nothing is sent until the advocate presses Confirm and send.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
    });
    expect(f.calls.filter((c) => c.url.includes('/v1/model'))).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(f.calls.filter((c) => c.url.includes('/v1/model'))).toHaveLength(1);
  });
});
