// Paper size taken up from the store: a size another tab or device stored is shown and downloaded, a choice made here is
// kept while an older read is still running, a record with no size stays on A4, and a refused paper write ends on the
// size the store holds. A paper write in flight does not hold back margins. Invented data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Paragraph, Party, SectionId } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import type { DraftStore } from '../contract';
import { readZipEntry } from '../export/zip';

// A margin write that never settles: the paper take up must not wait for it.
vi.mock('./marginWriter', () => ({
  createMarginWriter: () => ({ write: () => new Promise(() => undefined) }),
}));

const NAME_A = ['Zorvan', 'Quillfeather'].join(' ');
const NAME_B = ['Mirel', 'Tandakar'].join(' ');
const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: NAME_A, aliases: [], description: 'a teacher' },
  { id: 'p2', role: 'respondent', order: 2, name: NAME_B, aliases: [], description: 'the employer' },
];
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' });
const section = (sectionId: SectionId, paragraphs: Paragraph[]) => ({
  sectionId, status: 'approved' as const, currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const matter = (): MatterBodyV1 => ({
  ...emptyMatter(),
  parties,
  sections: {
    facts: section('facts', [para('f1', `${NAME_A} served the respondent for ten years.`)]),
    grounds: section('grounds', [para('g1', 'The order is void for want of notice.')]),
  },
});

const now = (): string => NOW;
const newId = (): string => 'id-paper';
const oneToken = (): string => 'fake-id-token';
const nothing = (): undefined => undefined;
const TEMPLATES = [DEFAULT_TEMPLATE];
const failFetch = (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;

const tw = (inches: number): number => Math.round(inches * 1440);
const versionsText = (other: number): string => JSON.stringify({ [DEVICE]: 1, other });

let saved: { blob: Blob; url: string }[] = [];
const urlStatics = { create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'), revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL') };

const element = (store: DraftStore, storedVersions?: string) => (
  <MatterWorkspace
    draftId="d1"
    store={store}
    deviceId={DEVICE}
    templates={TEMPLATES}
    relayBaseUrl="https://relay.example.com"
    getIdToken={oneToken}
    accountKey="sub-0001"
    fetchImpl={failFetch}
    now={now}
    newId={newId}
    onRelayCall={nothing}
    onClose={nothing}
    {...(storedVersions === undefined ? {} : { storedVersions })}
  />
);

const mount = (over: Partial<DraftRecord['meta']> = {}) => {
  const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented petition', docType: 'petition', ...over }, matter())]);
  return { store, rows };
};

// Another tab stores a paper size and a new version: the store row changes first, then the view is told of it.
const setStored = (rows: Map<string, DraftRecord>, paper: string | undefined, other: number): void => {
  const current = rows.get('d1');
  if (current === undefined) throw new Error('no draft row');
  const meta: Partial<DraftRecord['meta']> = { ...current.meta, versions: { [DEVICE]: 1, other } };
  if (paper === undefined) delete meta.paperSize;
  else meta.paperSize = paper as DraftRecord['meta']['paperSize'];
  rows.set('d1', { ...current, meta: meta as DraftRecord['meta'] });
};

const paperSelect = (): HTMLSelectElement => screen.getByLabelText('Paper size') as HTMLSelectElement;

const openExport = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
  });
  await waitFor(() => expect(paperSelect()).toBeTruthy());
};

const settle = async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
};

const clickDownload = async () => {
  await act(async () => {
    const button = screen.queryByRole('button', { name: 'Download Word file' })
      ?? screen.getByRole('button', { name: 'Download anyway' });
    fireEvent.click(button);
  });
  // Open points on the shorter screen ask once: confirm the deliberate download.
  const yes = screen.queryByRole('button', { name: 'Yes, download anyway' });
  if (yes !== null) await act(async () => { fireEvent.click(yes); });
  await waitFor(() => expect(saved).toHaveLength(1));
};

const blobBytes = (b: Blob): Promise<Uint8Array> => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
  r.onerror = () => reject(r.error ?? new Error('read failed'));
  r.readAsArrayBuffer(b);
});
const inflate = async (b: Uint8Array): Promise<Uint8Array> => {
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter();
  void w.write(new Uint8Array(b));
  void w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
};
const documentXml = async (blob: Blob): Promise<string> => {
  let bytes: Uint8Array | null = null;
  await act(async () => {
    bytes = await readZipEntry(await blobBytes(blob), 'word/document.xml', inflate);
  });
  return new TextDecoder().decode(bytes!);
};

beforeEach(() => {
  saved = [];
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
    value: (blob: Blob) => { const url = `blob:fake-${saved.length + 1}`; saved.push({ blob, url }); return url; } });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  for (const [key, d] of [['createObjectURL', urlStatics.create], ['revokeObjectURL', urlStatics.revoke]] as const) {
    if (d === undefined) Reflect.deleteProperty(URL, key);
    else Object.defineProperty(URL, key, d);
  }
});

describe('MatterWorkspace: a paper size taken up from the store', () => {
  it('shows a size another tab stored and downloads with it', async () => {
    const { store, rows } = mount();
    const view = render(element(store));
    setStored(rows, 'legal', 2);
    view.rerender(element(store, versionsText(2)));
    await openExport();
    await waitFor(() => expect(paperSelect().value).toBe('legal'));
    await clickDownload();
    const xml = await documentXml(saved[0]!.blob);
    // Legal (F.S.) is 215.9 mm by 355.6 mm in the default court template's paper list.
    expect(xml).toMatch(new RegExp(`<w:pgSz[^>]*w:w="${tw(215.9 / 25.4)}"`));
  });

  it('keeps a size chosen here while an older read of the store is still running', async () => {
    const { store, rows } = mount();
    let holdNext = false;
    let held = false;
    let release: () => void = () => undefined;
    const original = store.get;
    // Only the first read after the new version is held; it answers with the record as it was when it was asked.
    const holding: DraftStore = {
      ...store,
      get: vi.fn((id: string) => {
        if (!holdNext) return original(id);
        holdNext = false;
        held = true;
        const snapshot = rows.get(id) ?? null;
        return new Promise<DraftRecord | null>((resolve) => {
          release = () => resolve(snapshot);
        });
      }),
    };
    const view = render(element(holding));
    setStored(rows, 'legal', 2);
    holdNext = true;
    view.rerender(element(holding, versionsText(2)));
    await openExport();
    fireEvent.change(paperSelect(), { target: { value: 'A4' } });
    await waitFor(() => expect(rows.get('d1')?.meta.paperSize).toBe('A4'));
    expect(held).toBe(true);
    await act(async () => {
      release();
    });
    await settle();
    expect(paperSelect().value).toBe('A4');
  });

  it('keeps A4 when the stored record holds no size', async () => {
    const { store, rows } = mount({ paperSize: 'legal' });
    const view = render(element(store));
    await openExport();
    expect(paperSelect().value).toBe('legal');
    const current = rows.get('d1')!;
    const meta: Partial<DraftRecord['meta']> = { ...current.meta, versions: { [DEVICE]: 1, other: 2 } };
    delete meta.paperSize;
    rows.set('d1', { ...current, meta: meta as DraftRecord['meta'] });
    view.rerender(element(store, versionsText(2)));
    await settle();
    expect(paperSelect().value).toBe('A4');
    await clickDownload();
    const xml = await documentXml(saved[0]!.blob);
    expect(xml).toMatch(new RegExp(`<w:pgSz[^>]*w:w="${tw(210 / 25.4)}"`));
  });

  it('ends on the stored size when the paper write is refused', async () => {
    const { store, rows } = mount();
    const refusing: DraftStore = { ...store, replaceIf: vi.fn(async () => false) };
    render(element(refusing));
    await openExport();
    fireEvent.change(paperSelect(), { target: { value: 'legal' } });
    await waitFor(() => expect(paperSelect().value).toBe('A4'));
    expect(rows.get('d1')?.meta.paperSize).toBe('A4');
  });

  it('takes up a stored size while a margin write is still in flight', async () => {
    const { store, rows } = mount();
    const view = render(element(store));
    await openExport();
    const top = screen.getAllByLabelText('Top').find((node) => node.tagName === 'INPUT') as HTMLInputElement;
    fireEvent.change(top, { target: { value: '2' } });
    setStored(rows, 'legal', 2);
    view.rerender(element(store, versionsText(2)));
    await waitFor(() => expect(paperSelect().value).toBe('legal'));
  });
});
