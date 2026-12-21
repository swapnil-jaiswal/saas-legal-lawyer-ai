// Margin write outcomes: only the newest write for a document decides whether the margin-not-saved alert shows.
// Controlled promises let an older write settle after a newer one has started, in any order. Made-up values only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { DraftRecord } from '@arzi/core/types';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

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
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties, ...over });
const MARGIN_ERROR = 'Your margin change was not saved. The draft still prints with the last margins saved.';
const stableNow = () => NOW;
const stableNewId = () => 'id-margin';
const stableFetch = vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const mount = (onStored?: () => void) => {
  const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented petition', docType: 'petition' }, matter())]);
  const view = render(
    <MatterWorkspace
      draftId="d1"
      store={store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={stableFetch}
      now={stableNow}
      newId={stableNewId}
      onRelayCall={() => undefined}
      onClose={() => undefined}
      {...(onStored === undefined ? {} : { onStored })}
    />,
  );
  return { store, rows, view };
};

const topField = (): HTMLInputElement => {
  const el = screen.getAllByLabelText('Top').find((node) => node.tagName === 'INPUT');
  if (el === undefined) throw new Error('no Top margin field');
  return el as HTMLInputElement;
};

const openExport = async () => {
  await tick(20);
  fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
  await tick(20);
};

const settle = async (index: number, saved: boolean, savedRecord: DraftRecord | null = null) => {
  const pending = marginWrites.writes[index];
  if (pending === undefined) throw new Error(`no margin write ${index}`);
  await act(async () => {
    pending.resolve({ saved, record: savedRecord });
    await Promise.resolve();
  });
  await tick(20);
};

const marginAlert = () => screen.queryByText(MARGIN_ERROR);

beforeEach(() => {
  marginWrites.reset();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('MatterWorkspace: margin write outcomes', () => {
  it('shows no error when an older write fails after a newer one started and the newest succeeds', async () => {
    mount();
    await openExport();
    fireEvent.change(topField(), { target: { value: '1.2' } });
    fireEvent.change(topField(), { target: { value: '1.3' } });
    expect(marginWrites.writes).toHaveLength(2);
    expect(marginWrites.writes.map((w) => w.documentId)).toEqual(['petition', 'petition']);
    await settle(0, false);
    expect(marginAlert()).toBeNull();
    await settle(1, true);
    expect(marginAlert()).toBeNull();
  });

  // Decision: the newest write for a document alone decides its alert, so a late success of an older write never
  // hides a real failure of the newest one.
  it('shows the error when the newest write fails even after an older write succeeds late', async () => {
    mount();
    await openExport();
    fireEvent.change(topField(), { target: { value: '1.2' } });
    fireEvent.change(topField(), { target: { value: '1.3' } });
    await settle(1, false);
    expect(marginAlert()).not.toBeNull();
    await settle(0, true);
    expect(marginAlert()).not.toBeNull();
  });

  it('shows the error when both overlapping writes fail', async () => {
    mount();
    await openExport();
    fireEvent.change(topField(), { target: { value: '1.2' } });
    fireEvent.change(topField(), { target: { value: '1.3' } });
    await settle(0, false);
    await settle(1, false);
    expect(marginAlert()).not.toBeNull();
  });

  it('clears the error when a later write succeeds', async () => {
    mount();
    await openExport();
    fireEvent.change(topField(), { target: { value: '1.2' } });
    await settle(0, false);
    expect(marginAlert()).not.toBeNull();
    fireEvent.change(topField(), { target: { value: '1.4' } });
    await settle(1, true);
    expect(marginAlert()).toBeNull();
  });

  // Decision: petition and stay each keep their own margins, so a success on the stay application never hides a
  // failed petition margin save, and the failed petition save never puts an alert on the stay screen.
  it('keeps a petition failure apart from a stay success', async () => {
    mount();
    await openExport();
    fireEvent.change(topField(), { target: { value: '1.2' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Document' }), { target: { value: 'stay' } });
    await tick(20);
    fireEvent.change(topField(), { target: { value: '1.4' } });
    expect(marginWrites.writes.map((w) => w.documentId)).toEqual(['petition', 'stay']);
    await settle(0, false);
    expect(marginAlert()).toBeNull();
    await settle(1, true);
    expect(marginAlert()).toBeNull();
    fireEvent.change(screen.getByRole('combobox', { name: 'Document' }), { target: { value: 'petition' } });
    await tick(20);
    expect(marginAlert()).not.toBeNull();
  });

  it('does nothing when a margin write lands after the workspace unmounts', async () => {
    const onStored = vi.fn();
    const { rows, view } = mount(onStored);
    await openExport();
    fireEvent.change(topField(), { target: { value: '1.2' } });
    expect(marginWrites.writes).toHaveLength(1);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    view.unmount();
    await act(async () => {
      await Promise.resolve();
    });
    onStored.mockClear();
    await act(async () => {
      marginWrites.writes[0]!.resolve({ saved: true, record: rows.get('d1') ?? null });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onStored).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
