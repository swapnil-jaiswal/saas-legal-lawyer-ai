// The panel of the final Word file check. The rules are tested in core. Invented words only.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FinalWordPanel } from './FinalWordPanel';
import type { DraftRead } from './FinalWordPanel';
import { HiddenNameInDraft } from './finalWordReaders';
import type { EditedRead } from './finalWordReaders';
import { readFinalWordSetting } from './finalWordSetting';

const DRAFT = '1. The shop was sealed on 12.03.2030.\n2. The fee was Rs. 500/-.\n3. The seal stands.';
const EDITED = '1. The shop was sealed on 21.03.2030.\n2. The fee was Rs. 500/-.\n3. The seal stands.';
const docx = (name = 'edited.docx') => new File(['x'], name);
const show = (over: { file?: string | null; draft?: string | null; facts?: readonly string[]; names?: readonly string[]; comparedWith?: string;
  refusal?: EditedRead; draftRefusal?: DraftRead } = {}) => {
  const props = {
    readFile: vi.fn(async (_file: File): Promise<EditedRead> => (over.refusal !== undefined ? over.refusal
      : over.file === undefined ? { text: EDITED } : over.file === null ? { refusal: 'not_read' } : { text: over.file })),
    readDraft: vi.fn(async (): Promise<DraftRead> => {
      if (over.draftRefusal !== undefined) return over.draftRefusal;
      if (over.draft === null) return null;
      return {
        text: over.draft === undefined ? DRAFT : over.draft,
        ...(over.facts === undefined ? {} : { facts: over.facts }),
        ...(over.names === undefined ? {} : { names: over.names }),
      };
    }),
    ...(over.comparedWith === undefined ? {} : { comparedWith: over.comparedWith }),
    onClose: vi.fn(),
  };
  return { ...props, ...render(<FinalWordPanel {...props} />) };
};
const choose = (file: File) => { fireEvent.change(screen.getByLabelText('Choose the Word file'), { target: { files: [file] } }); };

afterEach(cleanup);

describe('FinalWordPanel', () => {
  it('names the draft document it compares with when the draft has two', () => {
    show({ comparedWith: 'Stay application' });
    expect(screen.getByText('This file is set beside the draft document \u201cStay application\u201d.')).toBeInTheDocument();
    cleanup();
    show();
    expect(screen.queryByText(/set beside the draft document/)).toBeNull();
  });
  it('says before any file what is read and that finding nothing is no proof', () => {
    show();
    expect(screen.getByRole('heading', { name: 'Check my final Word file' })).toBeInTheDocument();
    expect(screen.getByText(/It is not sent anywhere and not kept/)).toBeInTheDocument();
    expect(screen.getByText(/Finding nothing is no proof/)).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
  });
  it('lists each difference and marks a new value that is not among the confirmed facts', async () => {
    show();
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (1)' })).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Changed: \u201c12.03.2030.\u201d \u2192 \u201c21.03.2030.\u201d');
    expect(rows[0]).toHaveTextContent('Not in your confirmed facts');
    expect(rows[0]).toHaveTextContent('1. The shop was sealed on 21.03.2030.');
  });
  it('marks a difference as in facts when the new value is among the confirmed facts', async () => {
    show({ facts: ['The shop was sealed on 21.03.2030.'] });
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (1)' })).toBeInTheDocument();
    expect(screen.getAllByText(/21\.03\.2030/).length).toBeGreaterThan(0);
    expect(screen.queryByText('Not in your confirmed facts')).toBeNull();
  });
  it('passes the draft names to the comparison so a changed case name is looked at', async () => {
    show({ draft: '1. Ravi Kumar signed.', file: '1. Rohan Mehta signed.', names: ['Ravi Kumar', 'रवि कुमार'] });
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (1)' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('Ravi Kumar');
    cleanup();
    show({ draft: '1. रवि कुमार ने हस्ताक्षर किए।', file: '1. रोहन मेहता ने हस्ताक्षर किए।', names: ['Ravi Kumar', 'रवि कुमार'] });
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (1)' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('रवि कुमार');
  });
  it('keeps the sentence about proof beside an empty result', async () => {
    show({ file: DRAFT });
    choose(docx());
    expect(await screen.findByText('No difference between the draft and the Word file was found.')).toBeInTheDocument();
    expect(screen.getByText(/Finding nothing is no proof/)).toBeInTheDocument();
  });
  it('lists the draft words as removed when the Word file is empty', async () => {
    show({ file: '' });
    choose(docx());
    expect(await screen.findByRole('heading', { name: /Look at these places/ })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0);
  });
  it('refuses a file of another kind without reading it', async () => {
    const { readFile } = show();
    choose(docx('edited.pdf'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a file that ends in .docx.');
    expect(readFile).not.toHaveBeenCalled();
  });
  it('says which of the two could not be read, also when the reader throws', async () => {
    const first = show({ file: null });
    choose(docx());
    expect(await screen.findByRole('alert')).toHaveTextContent('This file could not be read.');
    first.unmount();
    const second = show({ draft: null });
    choose(docx());
    expect(await screen.findByRole('alert')).toHaveTextContent('The draft could not be prepared');
    second.unmount();
    const third = show();
    third.readFile.mockRejectedValue(new Error('broken'));
    choose(docx());
    expect(await screen.findByRole('alert')).toHaveTextContent('This file could not be read.');
  });
  it('says the file is over the limit, not that saving it again will help', async () => {
    show({ refusal: { refusal: 'too_large' } });
    choose(docx());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This file is over the 20 MB limit.');
    expect(alert).not.toHaveTextContent('Save it again');
  });
  it('says a protected file is locked with a password', async () => {
    show({ refusal: { refusal: 'password' } });
    choose(docx());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This file is locked with a password.');
    expect(alert).not.toHaveTextContent('Save it again');
  });
  it('says an old .doc file must be saved again as .docx, not that it is locked', async () => {
    show({ refusal: { refusal: 'old_doc' } });
    choose(docx());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This is an old .doc file. Open it in Word, save it as .docx and choose it again.');
    expect(alert).not.toHaveTextContent('locked with a password');
  });
  it('gives an old .doc file the old .doc message instead of asking for a .docx name', async () => {
    const { readFile } = show({ refusal: { refusal: 'old_doc' } });
    choose(docx('old-invented.doc'));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This is an old .doc file. Open it in Word, save it as .docx and choose it again.');
    expect(alert).not.toHaveTextContent('Choose a file that ends in .docx.');
    expect(readFile).toHaveBeenCalledTimes(1);
  });
  it('says in plain words that a hidden name in the draft was not put back, not Try again', async () => {
    const readFile = vi.fn(async (): Promise<EditedRead> => ({ text: EDITED }));
    const readDraft = vi.fn(async (): Promise<DraftRead> => { throw new HiddenNameInDraft(); });
    render(<FinalWordPanel readFile={readFile} readDraft={readDraft} onClose={vi.fn()} />);
    choose(docx());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('A masked name in the draft was never put back');
    expect(alert).not.toHaveTextContent('Try again');
  });
  it('clears the report when the draft document it was compared with changes', async () => {
    const readFile = vi.fn(async (): Promise<EditedRead> => ({ text: EDITED }));
    const readDraft = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT }));
    const onClose = vi.fn();
    const props = { readFile, readDraft, comparedWith: 'Stay application', onClose };
    const { rerender } = render(<FinalWordPanel {...props} />);
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (1)' })).toBeInTheDocument();
    rerender(<FinalWordPanel {...props} comparedWith="Affidavit" />);
    await waitFor(() => { expect(screen.queryByRole('heading', { name: 'Look at these places (1)' })).toBeNull(); });
  });
  it('asks to check again when the words of the draft changed while they were read', async () => {
    let finish = (_: DraftRead): void => undefined;
    const slow = vi.fn(() => new Promise<DraftRead>((resolve) => { finish = resolve; }));
    const readFile = vi.fn(async (): Promise<EditedRead> => ({ text: DRAFT }));
    const { rerender } = render(<FinalWordPanel readFile={readFile} readDraft={slow} onClose={vi.fn()} />);
    choose(docx());
    await waitFor(() => { expect(slow).toHaveBeenCalled(); });
    rerender(<FinalWordPanel readFile={readFile} onClose={vi.fn()}
      readDraft={vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT.replace('12.03.2030', '14.03.2030') }))} />);
    finish({ text: DRAFT });
    expect(await screen.findByText('The draft changed. Check the file again.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Look at these places (1)' })).toBeNull();
  });
  it('names nothing in words by a code when the result is shown', async () => {
    show();
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (1)' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/final_word\./);
  });
  it('keeps a file being read when the screen redraws and the draft words stay the same', async () => {
    let finish = (_: EditedRead): void => undefined;
    const readFile = vi.fn(() => new Promise<EditedRead>((resolve) => { finish = resolve; }));
    const same = () => vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT }));
    const { rerender } = render(<FinalWordPanel readFile={readFile} readDraft={same()} onClose={vi.fn()} />);
    choose(docx());
    rerender(<FinalWordPanel readFile={readFile} readDraft={same()} onClose={vi.fn()} />);
    finish({ text: EDITED });
    expect(await screen.findByRole('heading', { name: 'Look at these places (1)' })).toBeInTheDocument();
  });
  it('clears the report when the draft text changes and asks to check again', async () => {
    const readFile = vi.fn(async (): Promise<EditedRead> => ({ text: EDITED }));
    const onClose = vi.fn();
    const readDraftA = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT }));
    const readDraftB = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT.replace('12.03.2030', '14.03.2030') }));
    const { rerender } = render(<FinalWordPanel readFile={readFile} readDraft={readDraftA} onClose={onClose} />);
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (1)' })).toBeInTheDocument();
    rerender(<FinalWordPanel readFile={readFile} readDraft={readDraftB} onClose={onClose} />);
    await waitFor(() => { expect(screen.queryByRole('heading', { name: 'Look at these places (1)' })).toBeNull(); });
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByText('The draft changed. Check the file again.')).toBeInTheDocument();
  });
  it('compares with the words now on the screen when the draft changes while the file is still being read', async () => {
    let finish: (read: EditedRead) => void = () => undefined;
    const readFile = vi.fn(() => new Promise<EditedRead>((resolve) => { finish = resolve; }));
    const onClose = vi.fn();
    const readDraftA = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT }));
    const readDraftB = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT.replace('12.03.2030', '14.03.2030') }));
    const { rerender } = render(<FinalWordPanel readFile={readFile} readDraft={readDraftA} onClose={onClose} />);
    choose(docx());
    rerender(<FinalWordPanel readFile={readFile} readDraft={readDraftB} onClose={onClose} />);
    finish({ text: EDITED });
    expect(await screen.findByRole('heading', { name: /Look at these places/ })).toBeInTheDocument();
    expect(document.body.textContent).toContain('14.03.2030');
    expect(readDraftA).not.toHaveBeenCalled();
  });
  it('says in its limits what is listed and what is still not read', () => {
    show();
    const limits = screen.getByText(/Finding nothing is no proof/);
    expect(limits).toHaveTextContent('The file is compared paragraph by paragraph, not word by word');
    expect(limits).not.toHaveTextContent('Changed names, other changed words and removed paragraphs are not listed');
    expect(limits).toHaveTextContent('The Word reader puts each table cell on its own line, so a change moved between cells is shown on its own line');
    expect(limits).toHaveTextContent('Sums written in words, such as “five thousand rupees”, are compared');
    expect(limits).toHaveTextContent('other numbers written in words may not be read');
    expect(limits).toHaveTextContent('Only the body of the file is read; headers, footers and page numbers are not read');
    expect(limits).not.toHaveTextContent('Headers repeated at each page start are dropped');
  });
  it('shows no check heading when only folded other changes exist', async () => {
    show({ draft: '1. The fee was kept.', file: '1. The fee was held.' });
    choose(docx());
    expect(await screen.findByText('Other changes (1)')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Look at these places/ })).toBeNull();
  });
  it('announces the result and its count in a live region after reading', async () => {
    show();
    choose(docx());
    const heading = await screen.findByRole('heading', { name: 'Look at these places (1)' });
    expect(screen.getByRole('status')).toContainElement(heading);
  });
  it('shows a Hindi amount inside a long paragraph with the whole line', async () => {
    const long = (amount: string) => `1. ${'शब्द '.repeat(120)}शुल्क ${amount} दिया गया।`;
    show({ draft: long('रु. ५,००,०००/-'), file: long('रु. ६,००,०००/-') });
    choose(docx());
    const heading = await screen.findByRole('heading', { name: /Look at these places/ });
    expect(heading).toBeInTheDocument();
    const row = screen.getAllByRole('listitem')[0]!;
    expect(within(row).getByRole('blockquote')).toHaveTextContent('रु. ६,००,०००/-');
  });
  it('names a missing court template as the reason the draft cannot be prepared', async () => {
    show({ draftRefusal: { refusal: 'no_template' } });
    choose(docx());
    expect(await screen.findByRole('alert')).toHaveTextContent('This draft has no valid court template');
  });
  it('shows only the answer of the file chosen last', async () => {
    const { readFile } = show();
    let slow: (read: EditedRead) => void = () => undefined;
    readFile.mockImplementationOnce(() => new Promise((resolve) => { slow = resolve; }));
    choose(docx('first.docx'));
    expect(screen.getByRole('status')).toHaveTextContent('Reading the file');
    readFile.mockResolvedValueOnce({ text: DRAFT });
    choose(docx('second.docx'));
    expect(await screen.findByText('No difference between the draft and the Word file was found.')).toBeInTheDocument();
    slow({ text: EDITED });
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(screen.getByText('No difference between the draft and the Word file was found.')).toBeInTheDocument();
  });
  it('reads the draft again for each file, and the same file can be chosen twice', async () => {
    const { readDraft } = show();
    choose(docx());
    await screen.findAllByRole('listitem');
    expect(screen.getByLabelText<HTMLInputElement>('Choose the Word file').value).toBe('');
    choose(docx());
    await waitFor(() => expect(readDraft).toHaveBeenCalledTimes(2));
  });
  it('reads the draft once when five redraws change nothing, and clears on a real draft change', async () => {
    const readFile = vi.fn(async (): Promise<EditedRead> => ({ text: EDITED }));
    const readDraft = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT }));
    const onClose = vi.fn();
    const { rerender } = render(<FinalWordPanel readFile={readFile} readDraft={readDraft} draftKey="d1" onClose={onClose} />);
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (1)' })).toBeInTheDocument();
    const before = readDraft.mock.calls.length;
    for (let i = 0; i < 5; i += 1) {
      rerender(<FinalWordPanel readFile={readFile} readDraft={vi.fn(async (): Promise<DraftRead> => readDraft())} draftKey="d1" onClose={onClose} />);
      await new Promise((resolve) => { setTimeout(resolve, 0); });
    }
    expect(readDraft.mock.calls.length - before).toBeLessThanOrEqual(1);
    expect(screen.getByRole('heading', { name: 'Look at these places (1)' })).toBeInTheDocument();
    const changed = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT.replace('12.03.2030', '14.03.2030') }));
    rerender(<FinalWordPanel readFile={readFile} readDraft={changed} draftKey="d2" onClose={onClose} />);
    await waitFor(() => { expect(screen.queryByRole('heading', { name: 'Look at these places (1)' })).toBeNull(); });
    expect(screen.getByText('The draft changed. Check the file again.')).toBeInTheDocument();
  });
  it('closes by its button', () => {
    const { onClose } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Close the check' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('readFinalWordSetting', () => {
  it('is off unless the switch says on', () => {
    expect(readFinalWordSetting({})).toEqual({ enabled: false });
    expect(readFinalWordSetting({ VITE_FINAL_WORD_CHECK: 'yes' })).toEqual({ enabled: false });
    expect(readFinalWordSetting({ VITE_FINAL_WORD_CHECK: ' ON ' })).toEqual({ enabled: true });
  });
});
