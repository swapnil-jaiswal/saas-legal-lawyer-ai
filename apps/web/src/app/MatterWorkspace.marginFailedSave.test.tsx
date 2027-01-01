// Failed margin saves: the download uses the last margins that were stored for the document, the field keeps
// the typed number, and Download waits for a margin save that is still running. Made-up values only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Paragraph, Party, SectionId } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import type { MarginOverride } from '@arzi/core/margins';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { readZipEntry } from '../export/zip';

const marginWrites = vi.hoisted(() => {
  const writes: Array<{
    documentId: string;
    next: unknown;
    resolve: (result: { saved: boolean; record: DraftRecord | null }) => void;
  }> = [];
  return {
    writes,
    reset(): void {
      writes.length = 0;
    },
    write(documentId: string, next: unknown): Promise<{ saved: boolean; record: DraftRecord | null }> {
      return new Promise((resolve) => {
        writes.push({ documentId, next, resolve });
      });
    },
  };
});

vi.mock('./marginWriter', () => ({
  createMarginWriter: () => ({ write: marginWrites.write }),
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

const MARGIN_ERROR = 'Your margin change was not saved. The draft still prints with the last margins saved.';
const SAVED_P: MarginOverride = { topIn: 1.4, bottomIn: 1, leftIn: 1.4, rightIn: 1 };
const SAVED_STAY: MarginOverride = { topIn: 1.2, bottomIn: 1.1, leftIn: 1.1, rightIn: 1.1 };

let saved: { blob: Blob; url: string }[] = [];
const urlStatics = { create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'), revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL') };

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const topField = (): HTMLInputElement => {
  const el = screen.getAllByLabelText('Top').find((node) => node.tagName === 'INPUT');
  if (el === undefined) throw new Error('no Top margin field');
  return el as HTMLInputElement;
};

const mount = (marginsByDoc?: Record<string, MarginOverride | null>) => {
  const body = matter();
  const { store, rows } = fakeStore([record({
    id: 'd1', title: 'Invented petition', docType: 'petition',
    ...(marginsByDoc === undefined ? {} : { marginsByDoc }),
  }, body)]);
  const view = render(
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
      newId={() => 'id-margin'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
    />,
  );
  return { store, rows, view };
};

const openExport = async () => {
  await tick(20);
  fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
  await tick(20);
};

const settle = async (index: number, savedOk: boolean, savedRecord: DraftRecord | null = null) => {
  const pending = marginWrites.writes[index];
  if (pending === undefined) throw new Error(`no margin write ${index}`);
  await act(async () => {
    pending.resolve({ saved: savedOk, record: savedRecord });
    await Promise.resolve();
  });
  await tick(20);
};

// The shorter check screen offers "Download anyway" with one confirm while open points stand on this draft.
const downloadAnywayButton = (): HTMLButtonElement => {
  expect(screen.queryByRole('button', { name: 'Download Word file' })).toBeNull();
  return screen.getByRole('button', { name: 'Download anyway' }) as HTMLButtonElement;
};
const clickDownload = async (settleMs = true) => {
  const button = downloadAnywayButton();
  expect(button.disabled).toBe(false);
  await act(async () => {
    fireEvent.click(button);
  });
  const ask = screen.getByRole('region', { name: 'Download anyway?' });
  expect(within(ask).getByText('This paper still stands open:')).toBeTruthy();
  await act(async () => {
    fireEvent.click(within(ask).getByRole('button', { name: 'Yes, download anyway' }));
  });
  if (settleMs) for (let n = 0; n < 6; n += 1) await tick(50);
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
const tw = (inches: number): number => Math.round(inches * 1440);
const storedOverride = (recordToCopy: DraftRecord, doc: string, next: MarginOverride): DraftRecord => ({
  ...recordToCopy,
  meta: { ...recordToCopy.meta, marginsByDoc: { ...(recordToCopy.meta.marginsByDoc ?? {}), [doc]: next } },
});

beforeEach(() => {
  marginWrites.reset();
  saved = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true,
    value: (blob: Blob) => { const url = `blob:fake-${saved.length + 1}`; saved.push({ blob, url }); return url; } });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  for (const [key, d] of [['createObjectURL', urlStatics.create], ['revokeObjectURL', urlStatics.revoke]] as const) {
    if (d === undefined) Reflect.deleteProperty(URL, key);
    else Object.defineProperty(URL, key, d);
  }
});

describe('MatterWorkspace: a failed margin save', () => {
  it('keeps the typed number, shows the alert, and downloads with the last saved margins', async () => {
    const { rows } = mount({ petition: SAVED_P });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    expect(marginWrites.writes).toHaveLength(1);
    await settle(0, false);
    expect(topField().value).toBe('2');
    expect(screen.getByText(MARGIN_ERROR)).toBeTruthy();
    expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual(SAVED_P);
    await clickDownload();
    expect(saved).toHaveLength(1);
    const xml = await documentXml(saved[0]!.blob);
    expect(xml).toContain(`w:top="${tw(1.4)}"`);
    expect(xml).not.toContain(`w:top="${tw(2)}"`);
  });

  it('a retry that works clears the alert and downloads with the retry margins', async () => {
    const { rows } = mount({ petition: SAVED_P });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    await settle(0, false);
    expect(screen.getByText(MARGIN_ERROR)).toBeTruthy();
    fireEvent.change(topField(), { target: { value: '1.8' } });
    const retry: MarginOverride = { ...SAVED_P, topIn: 1.8 };
    const retryRecord = storedOverride(rows.get('d1')!, 'petition', retry);
    rows.set('d1', retryRecord);
    await settle(1, true, retryRecord);
    expect(screen.queryByText(MARGIN_ERROR)).toBeNull();
    expect(topField().value).toBe('1.8');
    expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual(retry);
    await clickDownload();
    const xml = await documentXml(saved[0]!.blob);
    expect(xml).toContain(`w:top="${tw(1.8)}"`);
  });

  it('when the first save works and the second fails, the download keeps the first saved margins', async () => {
    const { rows } = mount({ petition: SAVED_P });
    await openExport();
    fireEvent.change(topField(), { target: { value: '1.6' } });
    const first: MarginOverride = { ...SAVED_P, topIn: 1.6 };
    const firstRecord = storedOverride(rows.get('d1')!, 'petition', first);
    rows.set('d1', firstRecord);
    await settle(0, true, firstRecord);
    fireEvent.change(topField(), { target: { value: '2' } });
    await settle(1, false);
    expect(topField().value).toBe('2');
    expect(screen.getByText(MARGIN_ERROR)).toBeTruthy();
    expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual(first);
    await clickDownload();
    const xml = await documentXml(saved[0]!.blob);
    expect(xml).toContain(`w:top="${tw(1.6)}"`);
    expect(xml).not.toContain(`w:top="${tw(2)}"`);
  });

  it('waits for a running save when Download is pressed, then uses its outcome', async () => {
    const { rows } = mount({ petition: SAVED_P });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    await clickDownload(false);
    expect(saved).toHaveLength(0);
    const next: MarginOverride = { ...SAVED_P, topIn: 2 };
    const nextRecord = storedOverride(rows.get('d1')!, 'petition', next);
    rows.set('d1', nextRecord);
    await settle(0, true, nextRecord);
    await tick(100);
    expect(saved).toHaveLength(1);
    const xml = await documentXml(saved[0]!.blob);
    expect(xml).toContain(`w:top="${tw(2)}"`);
  });

  it('when a running save fails while Download waits, the download uses the earlier margins', async () => {
    mount({ petition: SAVED_P });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    await clickDownload(false);
    expect(saved).toHaveLength(0);
    await settle(0, false);
    await tick(100);
    expect(saved).toHaveLength(1);
    const xml = await documentXml(saved[0]!.blob);
    expect(xml).toContain(`w:top="${tw(1.4)}"`);
    expect(screen.getByText(MARGIN_ERROR)).toBeTruthy();
  });

  it('two quick changes, the first fails and the second works: no alert and the download uses the second', async () => {
    const { rows } = mount({ petition: SAVED_P });
    await openExport();
    fireEvent.change(topField(), { target: { value: '1.6' } });
    fireEvent.change(topField(), { target: { value: '1.8' } });
    expect(marginWrites.writes).toHaveLength(2);
    await settle(0, false);
    const next: MarginOverride = { ...SAVED_P, topIn: 1.8 };
    const recordNext = storedOverride(rows.get('d1')!, 'petition', next);
    rows.set('d1', recordNext);
    await settle(1, true, recordNext);
    expect(topField().value).toBe('1.8');
    expect(screen.queryByText(MARGIN_ERROR)).toBeNull();
    await clickDownload();
    const xml = await documentXml(saved[0]!.blob);
    expect(xml).toContain(`w:top="${tw(1.8)}"`);
  });

  it('closing the draft while a save is running writes nothing more and leaves the stored record as it was', async () => {
    const { rows, view } = mount({ petition: SAVED_P });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    expect(marginWrites.writes).toHaveLength(1);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    view.unmount();
    await act(async () => {
      marginWrites.writes[0]!.resolve({ saved: false, record: null });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual(SAVED_P);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('drops a Download pressed on the petition when the document switches while the margin save runs', async () => {
    const { rows } = mount({ petition: SAVED_P, stay: SAVED_STAY });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    await clickDownload(false);
    expect(saved).toHaveLength(0);
    fireEvent.change(screen.getByRole('combobox', { name: 'Document' }), { target: { value: 'stay' } });
    await tick(20);
    const next: MarginOverride = { ...SAVED_P, topIn: 2 };
    const nextRecord = storedOverride(rows.get('d1')!, 'petition', next);
    rows.set('d1', nextRecord);
    await settle(0, true, nextRecord);
    await tick(100);
    // The request belonged to the petition and the petition is not the document shown: nothing is downloaded, and
    // never the stay's file in its place.
    expect(saved).toHaveLength(0);
  });

  it('a Download pressed on the stay is not lost while a margin save of the petition still runs', async () => {
    mount({ petition: SAVED_P, stay: SAVED_STAY });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    await clickDownload(false);
    fireEvent.change(screen.getByRole('combobox', { name: 'Document' }), { target: { value: 'stay' } });
    await tick(20);
    await clickDownload(false);
    await tick(100);
    expect(saved).toHaveLength(1);
  });

  it('a double press of Download while a save runs gives one file', async () => {
    const { rows } = mount({ petition: SAVED_P });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    await act(async () => {
      fireEvent.click(downloadAnywayButton());
    });
    const ask = screen.getByRole('region', { name: 'Download anyway?' });
    await act(async () => {
      fireEvent.click(within(ask).getByRole('button', { name: 'Yes, download anyway' }), { detail: 1 });
      fireEvent.click(within(ask).getByRole('button', { name: 'Yes, download anyway' }), { detail: 2 });
    });
    expect(saved).toHaveLength(0);
    const next: MarginOverride = { ...SAVED_P, topIn: 2 };
    const nextRecord = storedOverride(rows.get('d1')!, 'petition', next);
    rows.set('d1', nextRecord);
    await settle(0, true, nextRecord);
    await tick(100);
    expect(saved).toHaveLength(1);
  });

  it('closing the draft while Download waits gives no file', async () => {
    const { view } = mount({ petition: SAVED_P });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    await clickDownload(false);
    expect(saved).toHaveLength(0);
    view.unmount();
    await act(async () => {
      marginWrites.writes[0]!.resolve({ saved: false, record: null });
      await Promise.resolve();
      await Promise.resolve();
    });
    await tick(100);
    expect(saved).toHaveLength(0);
  });

  it('uses a paper size chosen while Download waits', async () => {
    const { rows } = mount({ petition: SAVED_P });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    await clickDownload(false);
    fireEvent.change(screen.getByLabelText('Paper size'), { target: { value: 'legal' } });
    await tick(20);
    const next: MarginOverride = { ...SAVED_P, topIn: 2 };
    const nextRecord = storedOverride(rows.get('d1')!, 'petition', next);
    rows.set('d1', nextRecord);
    await settle(0, true, nextRecord);
    await tick(100);
    expect(saved).toHaveLength(1);
    const xml = await documentXml(saved[0]!.blob);
    // Legal (F.S.) is 215.9 mm by 355.6 mm in the default court template's paper list.
    expect(xml).toMatch(new RegExp(`<w:pgSz[^>]*w:w="${tw(215.9 / 25.4)}"`));
    expect(xml).toMatch(new RegExp(`<w:pgSz[^>]*w:h="${tw(355.6 / 25.4)}"`));
  });

  it('keeps petition failure and typed text apart from a stay success', async () => {
    const { rows } = mount({ petition: SAVED_P, stay: SAVED_STAY });
    await openExport();
    fireEvent.change(topField(), { target: { value: '2' } });
    await settle(0, false);
    fireEvent.change(screen.getByRole('combobox', { name: 'Document' }), { target: { value: 'stay' } });
    await tick(20);
    fireEvent.change(topField(), { target: { value: '2.2' } });
    const stayNext: MarginOverride = { ...SAVED_STAY, topIn: 2.2 };
    const stayRecord = storedOverride(rows.get('d1')!, 'stay', stayNext);
    rows.set('d1', stayRecord);
    await settle(1, true, stayRecord);
    expect(screen.queryByText(MARGIN_ERROR)).toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: 'Document' }), { target: { value: 'petition' } });
    await tick(20);
    expect(topField().value).toBe('2');
    expect(screen.getByText(MARGIN_ERROR)).toBeTruthy();
    await clickDownload();
    const xml = await documentXml(saved[0]!.blob);
    expect(xml).toContain(`w:top="${tw(1.4)}"`);
  });
});
