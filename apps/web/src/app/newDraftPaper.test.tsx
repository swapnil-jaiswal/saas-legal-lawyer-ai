// Piece FX5, Part C finding 2, the way the reviewer met it: with a default petition set that names Legal, the form
// showed A4 checked and the store made a Legal draft the form had not shown. Now the form starts on the paper of the
// set, and a paper the advocate picks is the draft's own paper beside the copy of the set: the form, the stored meta
// and the paper the file prints on are one paper.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyMatter } from '@arzi/core/matterOps';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { PageSet } from '@arzi/core/pageFormat';
import { effectivePageValues, readDraftPageSettings } from '@arzi/core/pageSets';
import { translate } from '@arzi/core/i18n';
import type { DraftStore, GoogleAuth } from '../contract';
import { PAGE_SETS_STORAGE_KEY } from '../contractPages';
import { App } from './App';
import { createApprovalStore } from './approval';
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA } from './appFakes';

const LEGAL_SET = { id: 'set-legal', name: 'Invented Forum Pages', values: { paper: { size: 'legal' as const } }, updatedAt: NOW };
const A4_SET = { id: 'set-a4', name: 'Invented Sessions Pages', values: { paper: { size: 'A4' as const } }, updatedAt: NOW };
const CUSTOM_SET = {
  id: 'set-custom',
  name: 'Invented Custom Pages',
  values: { paper: { size: 'custom' as const, widthMm: 203, heightMm: 330 } },
  updatedAt: NOW,
};

/** The named sets this browser holds, written before the screen is opened: one set per document type. */
const seedSets = (sets: PageSet[], defaults: Record<string, string>): void => {
  window.localStorage.setItem(PAGE_SETS_STORAGE_KEY, JSON.stringify({ kind: 'arzi-page-sets', version: 1, sets, defaults }));
};

const approvals = () => {
  const allowed = new Map<string, string>();
  const storage = {
    getItem: (key: string) => allowed.get(key) ?? null,
    setItem: (key: string, value: string) => void allowed.set(key, value),
    removeItem: (key: string) => void allowed.delete(key),
  };
  return createApprovalStore(storage);
};

const renderApp = (store: DraftStore, auth: GoogleAuth = fakeAuth(sessionA).auth) => {
  let n = 0;
  render(
    <App
      auth={auth}
      relay={fakeRelay({ ok: true, data: meOk })}
      openStore={async () => store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-12'}
      now={() => NOW}
      newId={() => `new-${n++}`}
      approval={approvals()}
    />,
  );
};

const goToDrafts = async (): Promise<void> => {
  const nav = await screen.findByRole('navigation', { name: /^(Main|मुख्य)$/ });
  await userEvent.click(within(nav).getByRole('button', { name: 'Drafts' }));
};

/** The record the form's submit stored. */
const storedRecord = (store: DraftStore) => {
  const record = vi.mocked(store.put).mock.calls[0]?.[0];
  if (record === undefined) throw new Error('nothing was stored');
  return record;
};

// Item 12 of the phone review: "More choices" starts closed, so the paper radios are opened before they are read
// or picked, the way an advocate does.
const openMore = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'More choices' }));
};

const create = async (title: string): Promise<void> => {
  await userEvent.type(await screen.findByRole('textbox', { name: 'Case title' }), title);
  await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
};

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  window.localStorage.clear();
});

describe('the new draft form and the paper of the default set', () => {
  it('shows the paper of the set, and stores the draft on that paper', async () => {
    seedSets([LEGAL_SET], { petition: LEGAL_SET.id });
    const { store } = fakeStore();
    renderApp(store);
    await goToDrafts();

    // What the screen says is the paper the draft is made on: closed, the summary names it; opened, the radio is ticked.
    expect(screen.getByText('Legal (F.S.) · English')).toBeInTheDocument();
    await openMore();
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'A4' })).not.toBeChecked();

    await create('Invented legal writ');
    await vi.waitFor(() => expect(store.put).toHaveBeenCalled());

    const stored = storedRecord(store);
    expect(stored.meta.paperSize).toBe('legal');
    const settings = readDraftPageSettings(stored.body as MatterBodyV1);
    // The copy of the set is beside no own paper: the set's paper is the paper of the file.
    expect(settings?.fromSet).toEqual({ paper: { size: 'legal' } });
    expect(settings?.own).toEqual({});
    expect(effectivePageValues(settings).paper).toEqual({ size: 'legal' });
  });

  it('stores the paper the advocate picks as the draft own paper, and the form, the meta and the values agree', async () => {
    seedSets([LEGAL_SET], { petition: LEGAL_SET.id });
    const { store } = fakeStore();
    renderApp(store);
    await goToDrafts();

    await userEvent.type(await screen.findByRole('textbox', { name: 'Case title' }), 'Invented writ on A4');
    await openMore();
    await userEvent.click(screen.getByRole('radio', { name: 'A4' }));
    expect(screen.getByRole('radio', { name: 'A4' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    await vi.waitFor(() => expect(store.put).toHaveBeenCalled());

    const stored = storedRecord(store);
    expect(stored.meta.paperSize).toBe('A4');
    const settings = readDraftPageSettings(stored.body as MatterBodyV1);
    // The pick is the draft's own paper, beside the whole copy of the set, which still says Legal.
    expect(settings?.fromSet).toEqual({ paper: { size: 'legal' } });
    expect(settings?.own).toEqual({ paper: { size: 'A4' } });
    // The paper the writer lays over the template is the paper of the form and of the stored meta.
    expect(effectivePageValues(settings).paper).toEqual({ size: 'A4' });
  });

  it('moves the paper with the document type', async () => {
    seedSets([LEGAL_SET, A4_SET], { petition: LEGAL_SET.id, stay: A4_SET.id });
    const { store } = fakeStore();
    renderApp(store);
    await goToDrafts();

    expect(screen.getByText('Legal (F.S.) · English')).toBeInTheDocument();
    await openMore();
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).toBeChecked();
    // The stay application is one of the named rows of the new-draft form.
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    expect(screen.getByRole('radio', { name: 'A4' })).toBeChecked();

    await create('Invented stay on A4');
    await vi.waitFor(() => expect(store.put).toHaveBeenCalled());

    const stored = storedRecord(store);
    expect(stored.meta.paperSize).toBe('A4');
    expect(stored.meta.docType).toBe('stay');
    const settings = readDraftPageSettings(stored.body as MatterBodyV1);
    expect(settings?.setId).toBe(A4_SET.id);
    expect(settings?.own).toEqual({});
  });

  it('names a set with its own paper size, with the size, and keeps that size for the draft', async () => {
    seedSets([CUSTOM_SET], { petition: CUSTOM_SET.id });
    const { store } = fakeStore();
    renderApp(store);
    await goToDrafts();

    await openMore();
    expect(
      screen.getByText(
        translate('en', 'drafts.form.set_custom_paper', { set: 'Invented Custom Pages', width: 203, height: 330 }),
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'A4' })).not.toBeChecked();

    await create('Invented custom writ');
    await vi.waitFor(() => expect(store.put).toHaveBeenCalled());

    const settings = readDraftPageSettings(storedRecord(store).body as MatterBodyV1);
    // Nothing was picked, so no paper of the draft replaces the set's own size, and the file prints on it.
    expect(settings?.own).toEqual({});
    expect(effectivePageValues(settings).paper).toEqual({ size: 'custom', widthMm: 203, heightMm: 330 });
  });

  it('does not copy the default Lucknow page set into a Delhi High Court draft', async () => {
    // A set saved against the Lucknow default: margins, font, spacing and paper all differ from the Delhi template.
    const lucknowSet = {
      id: 'set-lucknow',
      name: 'Invented Lucknow Pages',
      values: { paper: { size: 'legal' as const }, topMm: 25.4, fontFamily: 'Cambria', lineSpacingMultiple: 1.8 },
      updatedAt: NOW,
    };
    seedSets([lucknowSet], { petition: lucknowSet.id });
    const { store } = fakeStore();
    renderApp(store);
    await goToDrafts();

    // Choosing the Delhi court means the Lucknow set does not decide the paper of this draft either.
    await userEvent.click(screen.getByRole('radio', { name: 'Delhi High Court' }));
    expect(screen.getByText('A4 · English')).toBeInTheDocument();
    await openMore();
    expect(screen.getByRole('radio', { name: 'A4' })).toBeChecked();

    await create('Invented Delhi writ');
    await vi.waitFor(() => expect(store.put).toHaveBeenCalled());

    const stored = storedRecord(store);
    expect(stored.meta.paperSize).toBe('A4');
    expect(stored.body.templateId).toBe('delhi-hc');
    // The Delhi template's own margins, font and spacing stand: no Lucknow page set is attached to the draft.
    expect(Object.hasOwn(stored.body, 'pageSettings')).toBe(false);
    expect(readDraftPageSettings(stored.body as MatterBodyV1)).toBeNull();
  });

  // Decision: a new document starts on the standard legal paper of the Lucknow Bench; A4 stays a per-document pick.
  it('stores a draft of a type with no default set on the standard legal paper', async () => {
    const { store } = fakeStore();
    renderApp(store);
    await goToDrafts();
    await openMore();
    expect(screen.getByRole('radio', { name: 'Legal (F.S.)' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'A4' })).not.toBeChecked();

    await create('Invented petition');
    await vi.waitFor(() => expect(store.put).toHaveBeenCalled());

    const stored = storedRecord(store);
    expect(stored.meta.paperSize).toBe('legal');
    expect(stored.body).toEqual({ ...emptyMatter(), caseDetails: { court: 'Allahabad High Court', bench: 'Lucknow Bench' }, paperLayout: 2 });
  });
});
