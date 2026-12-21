// Margin writes to DraftMeta: concurrent keystrokes are serialized, a refused replaceIf is retried on the newest
// record, and a write that cannot be stored answers false so the screen can surface it. Made-up values only.
import { describe, expect, it, vi } from 'vitest';
import type { MarginOverride } from '@arzi/core/margins';
import { marginsForDocument } from '@arzi/core/margins';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { createMarginWriter } from './marginWriter';

const A: MarginOverride = { topIn: 1, bottomIn: 1, leftIn: 1, rightIn: 1 };
const B: MarginOverride = { topIn: 2, bottomIn: 2, leftIn: 2, rightIn: 2 };

const setup = (refuse = 0) => {
  const { store, rows } = fakeStore([record({ id: 'd1' })]);
  if (refuse > 0) {
    const real = store.replaceIf.getMockImplementation();
    if (!real) throw new Error('fake store has no replaceIf');
    let left = refuse;
    store.replaceIf.mockImplementation(async (id, expected, next) => {
      if (left > 0) {
        left -= 1;
        return false;
      }
      return real(id, expected, next);
    });
  }
  const flush = vi.fn(async () => true);
  const writer = createMarginWriter({ store, recordId: () => 'd1', flush, deviceId: DEVICE, now: () => NOW });
  return { store, rows, flush, writer };
};

describe('margin writer', () => {
  it('serializes two quick writes so the last typed margins end up stored', async () => {
    const { rows, writer } = setup();
    const first = writer.write('petition', A);
    const second = writer.write('petition', B);
    expect((await first).saved).toBe(true);
    expect((await second).saved).toBe(true);
    expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual(B);
  });

  it('retries a refused replaceIf on the newest record instead of dropping the margins', async () => {
    const { rows, writer } = setup(2);
    expect((await writer.write('petition', A)).saved).toBe(true);
    expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual(A);
  });

  it('answers false when the margins cannot be stored at all', async () => {
    const { rows, writer } = setup(99);
    expect((await writer.write('petition', A)).saved).toBe(false);
    expect(rows.get('d1')?.meta.marginsByDoc).toBeUndefined();
  });

  it('answers false when the pending body edit cannot be flushed', async () => {
    const { rows, writer, flush } = setup();
    flush.mockResolvedValueOnce(false);
    expect((await writer.write('petition', A)).saved).toBe(false);
    expect(rows.get('d1')?.meta.margins).toBeUndefined();
  });

  // Review n21 (M2): the write hands back the record it stored, so the screen can republish the stored margins
  // instead of leaving its optimizer value to be wiped by a reload read raced by the flush's version bump.
  it('hands back the record it stored, carrying the margins it wrote', async () => {
    const { rows, writer } = setup();
    const result = await writer.write('petition', A);
    expect(result.saved).toBe(true);
    expect(result.record?.meta.marginsByDoc?.petition).toEqual(A);
    expect(result.record?.meta.id).toBe('d1');
    expect(rows.get('d1')?.meta.marginsByDoc?.petition).toEqual(A);
    const failed = await setup(99).writer.write('petition', A);
    expect(failed).toEqual({ saved: false, record: null });
  });

  it('reset removes the stored override', async () => {
    const { rows, writer } = setup();
    expect((await writer.write('petition', A)).saved).toBe(true);
    expect((await writer.write('petition', null)).saved).toBe(true);
    expect(rows.get('d1')?.meta.margins).toBeUndefined();
    expect(rows.get('d1')?.meta.marginsByDoc).toBeUndefined();
  });

  // Review n21, Sol 7: each document of a draft keeps its own margins, and an old shared value stays for the other.
  it('stores the petition and the stay application margins apart and reads them back apart', async () => {
    const { rows, writer } = setup();
    expect((await writer.write('petition', A)).saved).toBe(true);
    expect((await writer.write('stay', B)).saved).toBe(true);
    const meta = rows.get('d1')?.meta;
    if (meta === undefined) throw new Error('no draft');
    expect(marginsForDocument(meta, 'petition')).toEqual(A);
    expect(marginsForDocument(meta, 'stay')).toEqual(B);
    expect((await writer.write('stay', null)).saved).toBe(true);
    const after = rows.get('d1')?.meta;
    if (after === undefined) throw new Error('no draft');
    expect(marginsForDocument(after, 'stay')).toBeNull();
    expect(marginsForDocument(after, 'petition')).toEqual(A);
  });

  it('keeps the one shared value of an old draft for the document that was not changed', async () => {
    const { rows, writer } = setup();
    const row = rows.get('d1');
    if (row === undefined) throw new Error('no draft');
    rows.set('d1', { ...row, meta: { ...row.meta, margins: A } });
    expect((await writer.write('stay', B)).saved).toBe(true);
    const meta = rows.get('d1')?.meta;
    if (meta === undefined) throw new Error('no draft');
    expect(marginsForDocument(meta, 'petition')).toEqual(A);
    expect(marginsForDocument(meta, 'stay')).toEqual(B);
  });
});
