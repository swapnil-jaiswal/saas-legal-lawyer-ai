// F1 "New paper from this case": wiring on the real App and real workspace. Invented names and data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, record, sessionA, sessionB, settle } from './appFakes';

const NAMES = /zorvan|quillfeather|quill|feather|mirel|tandakar|zentapur/i;

const PARTIES: Party[] = [
  { id: 'a', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: ['Zorvan Bhai'], description: '' },
  { id: 'b', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
  { id: 'h', role: 'other_person', order: 3, name: 'Zentapur School', aliases: [], description: '', hidden: true },
];

const sourceBody = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(),
  docTypeId: 'petition',
  parties: PARTIES,
  bareFacts: 'Zorvan Quillfeather was dismissed by Mirel Tandakar at Zentapur School.',
  facts: [{
    id: 'f1', text: 'Zorvan Quillfeather was dismissed on 3 March 2026 by Mirel Tandakar.',
    source: 'bare_facts', status: 'confirmed', quote: null, createdAt: NOW,
  }],
  ...over,
});

const approvals = () => {
  const allowed = new Map<string, string>();
  return createApprovalStore({
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  });
};

type Call = { url: string; body: string };
const fakeFetch = () => {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === 'string' ? init.body : '';
    calls.push({ url, body });
    if (url.endsWith('/v1/model')) {
      const req = JSON.parse(body) as { requestId: string; task: string };
      return new Response(JSON.stringify({
        task: req.task, requestId: req.requestId, truncated: false,
        usage: { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 },
        drafts: { used: 1, limit: 10, remaining: 9 },
        output: { paragraphs: [{ id: 'mp1', text: 'A paragraph grounded in the confirmed fact.', factIds: ['f1'] }], questions: [] },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('{}', { status: 500 });
  });
  return { impl: impl as unknown as typeof fetch, calls };
};

const renderApp = (initial: DraftRecord[]) => {
  const fake = fakeStore(initial);
  const auth = fakeAuth(sessionA);
  const fetch = fakeFetch();
  let nextId = 0;
  render(
    <App
      auth={auth.auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => fake.store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => `new-${++nextId}`}
      approval={approvals()}
      workspace={{
        templates: [DEFAULT_TEMPLATE],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl: fetch.impl,
      }}
    />,
  );
  return { ...fake, auth, fetch };
};

const openFirstDraft = async (title = 'Invented source case') => {
  const nav = await screen.findByRole('navigation', { name: 'Main' });
  fireEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
  fireEvent.click(await screen.findByRole('button', { name: title }));
  await screen.findByRole('button', { name: 'More' });
  await settle(20);
};

const clickNewPaper = async (label = 'New paper from this case') => {
  const more = screen.getByRole('button', { name: 'More' });
  if (more.getAttribute('aria-expanded') !== 'true') fireEvent.click(more);
  fireEvent.click(await screen.findByRole('button', { name: label }));
};

const openNewPaperForm = async (label = 'New paper from this case') => {
  await clickNewPaper(label);
  return screen.findByRole('dialog', { name: 'New draft' });
};

const closeOpenDraft = async () => {
  const more = screen.getByRole('button', { name: 'More' });
  if (more.getAttribute('aria-expanded') !== 'true') fireEvent.click(more);
  fireEvent.click(await screen.findByRole('button', { name: 'Back to drafts' }));
};

const hasAlertMatching = (pattern: RegExp): boolean =>
  screen.queryAllByRole('alert').some((el) => pattern.test(el.textContent ?? ''));

const confirmRoles = () => {
  const box = screen.getByLabelText('These roles are correct') as HTMLInputElement;
  if (!box.checked) fireEvent.click(box);
};

const createButton = () => screen.getByRole('button', { name: 'Create and open draft' });

beforeEach(() => {
  localStorage.clear();
  document.documentElement.lang = 'en';
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('New paper from this case: wiring', () => {
  it('closes the More menu when "New paper from this case" opens the form', async () => {
    renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const more = screen.getByRole('button', { name: 'More' });
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(await screen.findByRole('button', { name: 'New paper from this case' }));
    expect(await screen.findByRole('dialog', { name: 'New draft' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'More' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'New paper from this case' })).toBeNull();
  });

  it('shows the not-saved sentence, creates nothing and leaves the source unchanged when the save fails', async () => {
    const body = sourceBody();
    const { store, rows } = renderApp([record({ id: 'd1', title: 'Invented source case' }, body as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const before = structuredClone(rows.get('d1'));

    const dialog = await openNewPaperForm();
    confirmRoles();
    const bare = screen.getAllByLabelText('Bare facts')[0] as HTMLTextAreaElement;
    fireEvent.change(bare, { target: { value: 'Zorvan Quillfeather typed an unsaved line.' } });
    store.replaceIf.mockRejectedValue(new Error('invented failure'));
    fireEvent.click(createButton());
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toMatch(/could not be saved/));
    expect(rows.size).toBe(1);
    expect(store.put).not.toHaveBeenCalled();
    expect(rows.get('d1')).toEqual(before);
  });

  it('shows the not-saved banner and opens no form when the flush before opening fails', async () => {
    const { store, rows } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const before = structuredClone(rows.get('d1'));
    const bare = screen.getAllByLabelText('Bare facts')[0] as HTMLTextAreaElement;
    fireEvent.change(bare, { target: { value: 'Zorvan Quillfeather typed an unsaved line.' } });
    store.replaceIf.mockRejectedValue(new Error('invented failure'));

    const more = screen.getByRole('button', { name: 'More' });
    if (more.getAttribute('aria-expanded') !== 'true') fireEvent.click(more);
    fireEvent.click(await screen.findByRole('button', { name: 'New paper from this case' }));
    await waitFor(() => expect(screen.getAllByRole('alert').some((el) => /could not be saved/.test(el.textContent ?? ''))).toBe(true));
    expect(screen.queryByRole('dialog', { name: 'New draft' })).toBeNull();
    expect(rows.size).toBe(1);
    expect(store.put).not.toHaveBeenCalled();
    expect(rows.get('d1')).toEqual(before);
  });

  it('shows a banner when the source cannot be read or is missing', async () => {
    const { store } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const openFromMenu = async () => {
      const more = screen.getByRole('button', { name: 'More' });
      if (more.getAttribute('aria-expanded') !== 'true') fireEvent.click(more);
      fireEvent.click(await screen.findByRole('button', { name: 'New paper from this case' }));
    };
    store.get.mockRejectedValueOnce(new Error('invented read failure'));
    await openFromMenu();
    await waitFor(() => expect(screen.getAllByRole('alert').some((el) => /could not be read/.test(el.textContent ?? ''))).toBe(true));
    expect(screen.queryByRole('dialog', { name: 'New draft' })).toBeNull();

    store.get.mockResolvedValueOnce(null);
    await openFromMenu();
    await waitFor(() => expect(screen.getAllByRole('alert').some((el) => /was not found/.test(el.textContent ?? ''))).toBe(true));
    expect(screen.queryByRole('dialog', { name: 'New draft' })).toBeNull();
  });

  it('refuses Create with a clear sentence when the source party ids changed', async () => {
    const { store, rows } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const dialog = await openNewPaperForm();
    confirmRoles();
    const rec = rows.get('d1')!;
    const body = rec.body as unknown as MatterBodyV1;
    rows.set('d1', {
      ...rec,
      body: { ...body, parties: [...body.parties, { id: 'extra', role: 'respondent', order: 4, name: 'Invented Extra', aliases: [], description: '' }] } as unknown as Record<string, unknown>,
    });
    fireEvent.click(createButton());
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toMatch(/parties in this case changed/));
    expect(rows.size).toBe(1);
    expect(store.put).not.toHaveBeenCalled();
  });

  it('links the new draft to its case and gives a third paper the first paper case id', async () => {
    const { rows } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const before = structuredClone(rows.get('d1'));
    const dialog = await openNewPaperForm();
    const title = within(dialog).getByRole('textbox', { name: 'Case title' });
    fireEvent.change(title, { target: { value: 'Invented second paper' } });
    confirmRoles();
    fireEvent.click(createButton());
    await waitFor(() => expect(rows.size).toBe(2));
    await settle(30);
    const second = rows.get('new-1');
    // Decision (F1 join): the case link is in the draft body under caseLink, not in meta.
    expect(second?.body.caseLink).toEqual({ root: 'd1', sourceDraftId: 'd1' });
    expect(second?.meta).not.toHaveProperty('caseId');
    expect(second?.meta).not.toHaveProperty('sourceDraftId');
    expect(rows.get('d1')).toEqual(before);
    expect(await screen.findByRole('heading', { name: 'Invented second paper' })).toBeInTheDocument();

    const thirdDialog = await openNewPaperForm();
    const thirdTitle = within(thirdDialog).getByRole('textbox', { name: 'Case title' });
    fireEvent.change(thirdTitle, { target: { value: 'Invented third paper' } });
    confirmRoles();
    fireEvent.click(createButton());
    await waitFor(() => expect(rows.size).toBe(3));
    await settle(30);
    const third = rows.get('new-2');
    expect(third?.body.caseLink).toEqual({ root: 'd1', sourceDraftId: 'new-1' });
    expect(rows.get('d1')).toEqual(before);
  });

  it('leaves the source record identical, opens the new draft and makes one draft from two quick presses', async () => {
    const { store, rows } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const before = structuredClone(rows.get('d1'));

    const dialog = await openNewPaperForm();
    const title = within(dialog).getByRole('textbox', { name: 'Case title' });
    fireEvent.change(title, { target: { value: 'Invented new paper' } });
    confirmRoles();
    fireEvent.click(createButton());
    fireEvent.click(createButton());

    await waitFor(() => expect(rows.size).toBe(2));
    await settle(50);
    expect(rows.size).toBe(2);
    expect(store.put).toHaveBeenCalledTimes(1);
    const made = rows.get('new-1');
    expect(made?.meta.title).toBe('Invented new paper');
    expect((made?.body as MatterBodyV1).parties.map((p) => p.name)).toContain('Zorvan Quillfeather');
    expect(rows.get('d1')).toEqual(before);
    expect(await screen.findByRole('heading', { name: 'Invented new paper' })).toBeInTheDocument();
  });

  it('creates nothing when the form is left without Create', async () => {
    const { store, rows } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const dialog = await openNewPaperForm();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New draft' })).toBeNull());
    await settle(20);
    expect(rows.size).toBe(1);
    expect(store.put).not.toHaveBeenCalled();
  });

  it('drops an answer that arrives after sign-out', async () => {
    const source = sourceBody();
    const { store, rows, auth } = renderApp([record({ id: 'd1', title: 'Invented source case' }, source as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    await openNewPaperForm();
    confirmRoles();

    const originalGet = store.get.getMockImplementation();
    if (originalGet === undefined) throw new Error('no get mock');
    let release: () => void = () => undefined;
    const late = new Promise<DraftRecord | null>((resolve) => {
      release = () => resolve(rows.get('d1') ?? null);
    });
    let armed = true;
    store.get.mockImplementation(async (id: string) => {
      if (armed && id === 'd1') {
        armed = false;
        return late;
      }
      return originalGet(id);
    });

    fireEvent.click(createButton());
    await waitFor(() => expect(armed).toBe(false));
    auth.emit(null);
    await settle(20);
    release();
    await settle(60);
    expect(store.put).not.toHaveBeenCalled();
    expect(rows.size).toBe(1);
    expect(screen.queryByRole('dialog', { name: 'New draft' })).toBeNull();
  });

  it('drops an answer that arrives after an account change', async () => {
    const source = sourceBody();
    const storeA = fakeStore([record({ id: 'd1', title: 'Invented source case' }, source as unknown as Record<string, unknown>)]);
    const storeB = fakeStore([]);
    const auth = fakeAuth(sessionA);
    const fetch = fakeFetch();
    render(
      <App
        auth={auth.auth}
        relay={fakeRelay({ ok: true, data: meOk })}
        openStore={async (key: string) => (key === sessionB.sub ? storeB.store : storeA.store)}
        deviceIdFor={() => DEVICE}
        startSync={fakeStartSync().startSync}
        clientId="test-client-id"
        today={() => '2026-12-12'}
        now={() => NOW}
        newId={() => 'new-1'}
        approval={approvals()}
        workspace={{ templates: [DEFAULT_TEMPLATE], relayBaseUrl: 'https://relay.example.com', getIdToken: () => sessionA.idToken, fetchImpl: fetch.impl }}
      />,
    );
    await openFirstDraft();
    await openNewPaperForm();
    confirmRoles();

    const originalGet = storeA.store.get.getMockImplementation();
    if (originalGet === undefined) throw new Error('no get mock');
    let release: () => void = () => undefined;
    const late = new Promise<DraftRecord | null>((resolve) => {
      release = () => resolve(storeA.rows.get('d1') ?? null);
    });
    let armed = true;
    storeA.store.get.mockImplementation(async (id: string) => {
      if (armed && id === 'd1') {
        armed = false;
        return late;
      }
      return originalGet(id);
    });

    fireEvent.click(createButton());
    await waitFor(() => expect(armed).toBe(false));
    auth.emit(sessionB);
    await settle(20);
    release();
    await settle(60);
    expect(storeA.store.put).not.toHaveBeenCalled();
    expect(storeB.store.put).not.toHaveBeenCalled();
    expect(storeA.rows.size).toBe(1);
    expect(storeB.rows.size).toBe(0);
  });

  it('starts the form in the source language', async () => {
    renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody({ draftLanguage: 'hi' }) as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const dialog = await openNewPaperForm();
    fireEvent.click(within(dialog).getByRole('button', { name: 'More choices' }));
    expect((within(dialog).getByRole('radio', { name: 'हिन्दी' }) as HTMLInputElement).checked).toBe(true);
  });

  it('sends no unmasked carried name when the new paper later drafts', async () => {
    const { rows, fetch } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const dialog = await openNewPaperForm();
    fireEvent.click(within(dialog).getByLabelText('Facts (1)'));
    confirmRoles();
    fireEvent.click(createButton());
    await waitFor(() => expect(rows.size).toBe(2));
    await settle(50);

    // The carried fact arrives proposed, marked from the earlier paper; the advocate confirms it again here.
    const carried = (rows.get('new-1')?.body as MatterBodyV1).facts[0];
    expect(carried).toMatchObject({ id: 'f1', status: 'proposed', carriedFrom: 'earlier_paper' });
    // The draft opens with its first unconfirmed fact marked, and the marked row's button says "Confirm this fact". The
    // mark is set just after the row is first drawn, so waiting for the plain "Confirm" passes only if it looks first.
    // Found by its words: a search by role walks the whole page each time and can use up the wait on a slow computer.
    fireEvent.click(await screen.findByText('Confirm this fact', { selector: 'button' }));
    await settle(50);

    // The new draft opens; go to its Draft tab and draft its first section through the real preview and send.
    fireEvent.click(await screen.findByRole('tab', { name: 'Draft' }));
    await settle(20);
    fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!);
    await screen.findByRole('region', { name: 'What will be sent' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
    await vi.waitFor(() => expect(fetch.calls.filter((call) => call.url.endsWith('/v1/model'))).toHaveLength(1), { timeout: 5000 });
    await settle(40); // a second, late send must still be counted
    const sent = fetch.calls.filter((call) => call.url.endsWith('/v1/model'));
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).not.toMatch(NAMES);
  });

  it('gives the new-paper notice a Dismiss button that clears it', async () => {
    const { store } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    store.get.mockRejectedValueOnce(new Error('invented read failure'));
    await clickNewPaper();
    await waitFor(() => expect(hasAlertMatching(/could not be read/)).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(hasAlertMatching(/could not be read/)).toBe(false));
  });

  it('clears the new-paper notice when the draft closes', async () => {
    const { store } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    store.get.mockRejectedValueOnce(new Error('invented read failure'));
    await clickNewPaper();
    await waitFor(() => expect(hasAlertMatching(/could not be read/)).toBe(true));
    await closeOpenDraft();
    await waitFor(() => expect(hasAlertMatching(/could not be read/)).toBe(false));
  });

  it('clears the new-paper notice when another account signs in', async () => {
    const storeA = fakeStore([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    const storeB = fakeStore([]);
    const auth = fakeAuth(sessionA);
    const fetch = fakeFetch();
    render(
      <App
        auth={auth.auth}
        relay={fakeRelay({ ok: true, data: meOk })}
        openStore={async (key: string) => (key === sessionB.sub ? storeB.store : storeA.store)}
        deviceIdFor={() => DEVICE}
        startSync={fakeStartSync().startSync}
        clientId="test-client-id"
        today={() => '2026-12-12'}
        now={() => NOW}
        newId={() => 'new-1'}
        approval={approvals()}
        workspace={{ templates: [DEFAULT_TEMPLATE], relayBaseUrl: 'https://relay.example.com', getIdToken: () => sessionA.idToken, fetchImpl: fetch.impl }}
      />,
    );
    await openFirstDraft();
    storeA.store.get.mockRejectedValueOnce(new Error('invented read failure'));
    await clickNewPaper();
    await waitFor(() => expect(hasAlertMatching(/could not be read/)).toBe(true));
    auth.emit(sessionB);
    await settle(30);
    await waitFor(() => expect(hasAlertMatching(/could not be read/)).toBe(false));
  });

  it('opens no form for a draft just left when the source read answers after the draft closes', async () => {
    const { store, rows } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const originalGet = store.get.getMockImplementation();
    if (originalGet === undefined) throw new Error('no get mock');
    let release: () => void = () => undefined;
    const late = new Promise<DraftRecord | null>((resolve) => {
      release = () => resolve(rows.get('d1') ?? null);
    });
    let armed = true;
    store.get.mockImplementation(async (id: string) => {
      if (armed && id === 'd1') {
        armed = false;
        return late;
      }
      return originalGet(id);
    });

    await clickNewPaper();
    await waitFor(() => expect(armed).toBe(false));
    await closeOpenDraft();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'More' })).toBeNull());
    release();
    await settle(60);
    expect(screen.queryByRole('dialog', { name: 'New draft' })).toBeNull();
    expect(rows.size).toBe(1);
    expect(store.put).not.toHaveBeenCalled();
  });

  it('refuses Create when a party name or role changes while Parties is ticked', async () => {
    const { store, rows } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const dialog = await openNewPaperForm();
    confirmRoles();
    const rec = rows.get('d1')!;
    const body = rec.body as unknown as MatterBodyV1;
    rows.set('d1', {
      ...rec,
      body: { ...body, parties: body.parties.map((party) => (party.id === 'a'
        ? { ...party, role: 'respondent' as const }
        : party)) } as unknown as Record<string, unknown>,
    });
    fireEvent.click(createButton());
    await waitFor(() => expect(within(dialog).getByRole('alert').textContent).toMatch(/parties in this case changed/));
    expect(rows.size).toBe(1);
    expect(store.put).not.toHaveBeenCalled();
  });

  it('does not refuse Create when a party changes and Parties is unticked', async () => {
    const { store, rows } = renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const dialog = await openNewPaperForm();
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /^Parties \(/ }));
    const rec = rows.get('d1')!;
    const body = rec.body as unknown as MatterBodyV1;
    rows.set('d1', {
      ...rec,
      body: { ...body, parties: [...body.parties, { id: 'extra', role: 'respondent', order: 4, name: 'Invented Extra', aliases: [], description: '' }] } as unknown as Record<string, unknown>,
    });
    fireEvent.click(createButton());
    await waitFor(() => expect(rows.size).toBe(2));
    await settle(30);
    expect(rows.get('new-1')).toBeDefined();
    expect(store.put).toHaveBeenCalledTimes(1);
  });

  it('starts reading at the heading of the form, and Escape gives the keyboard back to More once the menu closed', async () => {
    renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const opener = await screen.findByRole('button', { name: 'New paper from this case' });
    opener.focus();
    fireEvent.click(opener);
    const form = await screen.findByRole('dialog', { name: 'New draft' });
    expect(within(form).getByRole('heading', { name: 'New paper from this case' })).toHaveFocus();
    // The menu closed when its item was pressed, so its button is gone: the keyboard goes to More.
    expect(screen.getByRole('button', { name: 'More' }).getAttribute('aria-expanded')).toBe('false');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New draft' })).toBeNull());
    await waitFor(() => expect(screen.getByRole('button', { name: 'More' })).toHaveFocus());
  });

  it('gives the keyboard to More on Cancel when the press did not take the focus from a text box', async () => {
    renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody() as unknown as Record<string, unknown>)]);
    await openFirstDraft();
    const more = screen.getByRole('button', { name: 'More' });
    fireEvent.click(more);
    const opener = await screen.findByRole('button', { name: 'New paper from this case' });
    (document.querySelector('textarea') as HTMLTextAreaElement).focus();
    fireEvent.click(opener);
    const form = await screen.findByRole('dialog', { name: 'New draft' });
    fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(more).toHaveFocus());
  });

  it('starts a new writ from a Delhi High Court case on that court, and any other on the Lucknow Bench', async () => {
    renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody({ templateId: 'delhi-hc' }))]);
    await openFirstDraft();
    const form = within(await openNewPaperForm());
    expect((form.getByRole('radio', { name: /Delhi High Court/ }) as HTMLInputElement).checked).toBe(true);
    cleanup();
    renderApp([record({ id: 'd1', title: 'Invented source case' }, sourceBody())]);
    await openFirstDraft();
    const other = within(await openNewPaperForm());
    expect((other.getByRole('radio', { name: /Lucknow/ }) as HTMLInputElement).checked).toBe(true);
  });
});
