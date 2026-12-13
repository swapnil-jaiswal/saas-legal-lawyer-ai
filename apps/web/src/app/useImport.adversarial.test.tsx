// Hostile tests for the Import panel's state: what the advocate is shown, what reaches the matter, and what happens
// when a second import starts, when a press comes too early, or when the panel is gone before the read ends.
//
// The hook runs as the app runs it. Only the two readers are stood in for, exactly where the app injects them, and
// every wait is held with a promise the test opens itself: no timer, no sleep, no comparison of two short times.
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImportResult } from '@arzi/core/export';
import { messageFor } from '@arzi/core/messages';
import { useImport } from './useImport';
import type { ImportOptions } from './useImport';

type Reader = NonNullable<ImportOptions['read']>;

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  // A promise that is never awaited by the hook still must not report an unhandled rejection.
  promise.catch(() => undefined);
  return { promise, resolve, reject };
};

const imported = (text: string, over: Partial<ImportResult> = {}): ImportResult => ({
  kind: 'pasted', text, paragraphCount: text.split('\n').filter((l) => l.trim() !== '').length,
  annexure: null, messageKey: 'imported', ...over,
});

const pickable = (name: string): File => new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], name,
  { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });

const makeReader = (over: Partial<Reader> = {}): Reader => ({
  file: vi.fn(async (f: File) => ({ fileName: f.name, mime: f.type, bytes: new Uint8Array([1]), pasted: null })),
  text: vi.fn(async () => imported('Zorvan Quillfeather filed an invented petition.')),
  ...over,
});

/** Lets the hook's promise chain run to its end, as many turns as it needs. */
const settle = async (): Promise<void> => {
  await act(async () => {
    for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
  });
};

const mount = (over: Partial<Reader> = {}, onKeep = vi.fn()) => {
  const read = makeReader(over);
  const view = renderHook(() => useImport({ onKeep, read }));
  return { view, read, onKeep };
};

afterEach(cleanup);

describe('nothing enters the matter before the advocate keeps it', () => {
  it('holds the text, shows what was read, and calls onKeep only on the press', async () => {
    const gate = deferred<ImportResult>();
    const read = makeReader({ text: vi.fn(() => gate.promise) });
    const onKeep = vi.fn();
    const { result } = renderHook(() => useImport({ onKeep, read }));

    act(() => result.current.onPaste('Zorvan Quillfeather filed an invented petition.'));
    expect(result.current.busy).toBe(true);
    expect(result.current.pending).toBe(false);
    expect(onKeep).not.toHaveBeenCalled();

    gate.resolve(imported('Zorvan Quillfeather filed an invented petition.'));
    await settle();
    expect(onKeep).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
    expect(result.current.pending).toBe(true);
    expect(result.current.lastResult?.text).toBe('Zorvan Quillfeather filed an invented petition.');
    expect(result.current.resultText('imported')).toBe(messageFor('imported'));

    act(() => result.current.onResolvePending(true));
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onKeep).toHaveBeenCalledWith(imported('Zorvan Quillfeather filed an invented petition.'));
    expect(result.current.pending).toBe(false);
    // What was read is still shown after the decision, so the advocate can check it against the draft.
    expect(result.current.lastResult?.text).toBe('Zorvan Quillfeather filed an invented petition.');
  });

  it('a discarded import never reaches the matter, and its text stays visible', async () => {
    const text = 'Mirel Tandakar was heard on the invented date.';
    const { read, onKeep } = mount({ text: vi.fn(async () => imported(text)) });
    const onKeepFn = onKeep;
    const { result } = renderHook(() => useImport({ onKeep: onKeepFn, read }));

    act(() => result.current.onPaste(text));
    await settle();
    expect(result.current.pending).toBe(true);
    act(() => result.current.onResolvePending(false));
    expect(onKeepFn).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(false);
    expect(result.current.lastResult?.text).toBe(text);
  });

  it('keeps one result once, even when the press is repeated', async () => {
    const onKeep = vi.fn();
    const read = makeReader();
    const { result } = renderHook(() => useImport({ onKeep, read }));
    act(() => result.current.onPaste('Rovan Selk signed it.'));
    await settle();
    act(() => result.current.onResolvePending(true));
    act(() => result.current.onResolvePending(true));
    act(() => result.current.onResolvePending(true));
    expect(onKeep).toHaveBeenCalledTimes(1);
  });
});

describe('two imports at the same time do not mix', () => {
  it('refuses the second whole while the first is read: its reader is never called', async () => {
    const gate = deferred<ImportResult>();
    const read = makeReader({ text: vi.fn(() => gate.promise) });
    const onKeep = vi.fn();
    const { result } = renderHook(() => useImport({ onKeep, read }));

    act(() => result.current.onPaste('First, the invented order.'));
    expect(read.text).toHaveBeenCalledTimes(1);
    act(() => result.current.onPaste('Second, Mirel Tandakar answered.'));
    act(() => result.current.onPick(pickable('invented-answer.docx')));
    expect(read.text).toHaveBeenCalledTimes(1);
    expect(read.file).not.toHaveBeenCalled();

    gate.resolve(imported('First, the invented order.'));
    await settle();
    expect(result.current.pending).toBe(true);
    expect(result.current.lastResult?.text).toBe('First, the invented order.');
    act(() => result.current.onResolvePending(true));
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onKeep.mock.calls[0]?.[0]).toEqual(imported('First, the invented order.'));
    expect(read.text).toHaveBeenCalledTimes(1);
  });

  it('the next import starts only after the decision on the first, so no press can meet the wrong text', async () => {
    const first = deferred<ImportResult>();
    const second = deferred<ImportResult>();
    let started = 0;
    const read = makeReader({ text: vi.fn(() => { started += 1; return started === 1 ? first.promise : second.promise; }) });
    const onKeep = vi.fn();
    const { result } = renderHook(() => useImport({ onKeep, read }));

    act(() => result.current.onPaste('The first read text.'));
    expect(read.text).toHaveBeenCalledTimes(1);
    first.resolve(imported('The first read text.'));
    await settle();
    expect(result.current.pending).toBe(true);

    act(() => result.current.onPaste('The second text, still being read.'));
    expect(read.text).toHaveBeenCalledTimes(1);

    act(() => result.current.onResolvePending(true));
    expect(onKeep).toHaveBeenCalledTimes(1);
    expect(onKeep.mock.calls[0]?.[0]).toEqual(imported('The first read text.'));
    expect(result.current.pending).toBe(false);

    act(() => result.current.onPaste('The second text, still being read.'));
    expect(read.text).toHaveBeenCalledTimes(2);
    second.resolve(imported('The second text, still being read.'));
    await settle();
    expect(result.current.pending).toBe(true);
    expect(result.current.lastResult?.text).toBe('The second text, still being read.');
    act(() => result.current.onResolvePending(true));
    expect(onKeep).toHaveBeenCalledTimes(2);
    expect(onKeep.mock.calls[1]?.[0]).toEqual(imported('The second text, still being read.'));
  });
});

describe('an import that ends after the draft was closed changes nothing', () => {
  it('a read that lands after the panel is gone is not kept', async () => {
    const gate = deferred<ImportResult>();
    const read = makeReader({ text: vi.fn(() => gate.promise) });
    const onKeep = vi.fn();
    const { result, unmount } = renderHook(() => useImport({ onKeep, read }));
    act(() => result.current.onPaste('Zorvan Quillfeather filed an invented petition.'));
    unmount();

    gate.resolve(imported('Zorvan Quillfeather filed an invented petition.'));
    await settle();
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('a read that fails after the panel is gone is not kept and raises nothing', async () => {
    const gate = deferred<ImportResult>();
    const read = makeReader({ text: vi.fn(() => gate.promise) });
    const onKeep = vi.fn();
    const { result, unmount } = renderHook(() => useImport({ onKeep, read }));
    act(() => result.current.onPick(pickable('invented-order.docx')));
    unmount();

    gate.reject(new Error('the file was closed under it'));
    await settle();
    expect(onKeep).not.toHaveBeenCalled();
  });
});

describe('the reader refuses or fails: the advocate is told, and nothing waits', () => {
  it('a file above the limit is refused before its bytes are read', async () => {
    const read = makeReader({ file: vi.fn(async () => ({ tooLarge: true as const })) });
    const onKeep = vi.fn();
    const { result } = renderHook(() => useImport({ onKeep, read }));
    act(() => result.current.onPick(pickable('invented-order.docx')));
    await settle();
    expect(read.text).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/too large/i);
    expect(result.current.error).toMatch(/paste/i);
    expect(result.current.error).not.toContain('invented-order.docx');
    expect(result.current.pending).toBe(false);
    expect(result.current.lastResult).toBeNull();
    expect(result.current.busy).toBe(false);
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('a reader that throws gives the unreadable message, no pending text and no kept text', async () => {
    const read = makeReader({ text: vi.fn(async () => { throw new Error('damaged part'); }) });
    const onKeep = vi.fn();
    const { result } = renderHook(() => useImport({ onKeep, read }));
    act(() => result.current.onPaste('Zorvan Quillfeather filed an invented petition.'));
    await settle();
    expect(result.current.error).toBe(messageFor('unreadable'));
    expect(result.current.lastResult).toBeNull();
    expect(result.current.pending).toBe(false);
    expect(result.current.busy).toBe(false);
    expect(onKeep).not.toHaveBeenCalled();
  });

  it('a file that holds no text waits for nothing and keeps nothing', async () => {
    for (const empty of [
      imported('', { kind: 'txt', text: '', paragraphCount: 0, messageKey: 'empty' }),
      imported('', { kind: 'docx', text: '', paragraphCount: 0, messageKey: 'unreadable' }),
      imported('', { kind: 'unsupported', text: '', paragraphCount: 0, messageKey: 'unsupported' }),
    ]) {
      const read = makeReader({ text: vi.fn(async () => empty) });
      const onKeep = vi.fn();
      const { result } = renderHook(() => useImport({ onKeep, read }));
      act(() => result.current.onPick(pickable('invented-order.docx')));
      await settle();
      expect({ key: result.current.lastResult?.messageKey, pending: result.current.pending })
        .toEqual({ key: empty.messageKey, pending: false });
      act(() => result.current.onResolvePending(true));
      expect(onKeep).not.toHaveBeenCalled();
    }
  });

  it('an empty or blank paste is not read at all', async () => {
    const read = makeReader();
    const onKeep = vi.fn();
    const { result } = renderHook(() => useImport({ onKeep, read }));
    for (const blank of ['', '   ', '\n\t \n', '\u00a0\u00a0']) {
      act(() => result.current.onPaste(blank));
      await settle();
    }
    expect(read.text).not.toHaveBeenCalled();
    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.pending).toBe(false);
  });
});

describe('a PDF is attached, not read, and the advocate decides what happens to it', () => {
  const pdf = (): ImportResult => imported('', { kind: 'pdf', text: '', paragraphCount: 0, messageKey: 'pdf_attached_not_read',
    annexure: { description: 'PDF attachment', scanned: false } });

  it('waits with the annexure shown, and keeps the annexure on the press', async () => {
    const read = makeReader({ text: vi.fn(async () => pdf()) });
    const onKeep = vi.fn();
    const { result } = renderHook(() => useImport({ onKeep, read }));
    act(() => result.current.onPick(new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'invented-order.pdf', { type: 'application/pdf' })));
    await settle();
    expect(result.current.pending).toBe(true);
    expect(result.current.lastResult?.annexure).toEqual({ description: 'PDF attachment', scanned: false });
    expect(result.current.lastResult?.text).toBe('');
    expect(result.current.resultText('pdf_attached_not_read')).toBe(messageFor('pdf_attached_not_read'));
    act(() => result.current.onResolvePending(true));
    expect(onKeep).toHaveBeenCalledWith(pdf());
  });

  it('a discarded PDF adds no annexure and no text', async () => {
    const read = makeReader({ text: vi.fn(async () => pdf()) });
    const onKeep = vi.fn();
    const { result } = renderHook(() => useImport({ onKeep, read }));
    act(() => result.current.onPick(new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'invented-order.pdf', { type: 'application/pdf' })));
    await settle();
    act(() => result.current.onResolvePending(false));
    expect(onKeep).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(false);
  });
});
