// The panel of the final Word file check. The rules are tested in core. Invented words only.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FinalWordPanel } from './FinalWordPanel';
import type { DraftRead } from './FinalWordPanel';
import { HiddenNameInDraft } from './finalWordReaders';
import type { EditedRead } from './finalWordReaders';
import { readFinalWordSetting } from './finalWordSetting';

const DRAFT = '1. The shop was sealed on 12.03.2030.\n2. The fee was Rs. 500/-.\n3. The seal stands.';
const EDITED = '1. The shop was sealed on 21.03.2030.\n2. The fee was Rs. 500/-.\n3. The seal ____ stands.';
const docx = (name = 'edited.docx') => new File(['x'], name);
const show = (over: { file?: string | null; draft?: string | null; comparedWith?: string; refusal?: EditedRead;
  draftRefusal?: DraftRead } = {}) => {
  const props = {
    readFile: vi.fn(async (_file: File): Promise<EditedRead> => (over.refusal !== undefined ? over.refusal
      : over.file === undefined ? { text: EDITED } : over.file === null ? { refusal: 'not_read' } : { text: over.file })),
    readDraft: vi.fn(async (): Promise<DraftRead> => (over.draftRefusal !== undefined ? over.draftRefusal
      : over.draft === undefined ? { text: DRAFT } : over.draft === null ? null : { text: over.draft })),
    ...(over.comparedWith === undefined ? {} : { comparedWith: over.comparedWith }),
    onClose: vi.fn(),
  };
  return { ...props, ...render(<FinalWordPanel {...props} />) };
};
const choose = (file: File) => { fireEvent.change(screen.getByLabelText('Word file (.docx)'), { target: { files: [file] } }); };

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
  it('lists each finding with its paragraph and says which text holds it', async () => {
    show();
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (3)' })).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getByText('Date no longer in the file: 12.03.2030')).toBeInTheDocument();
    expect(rows[0]).toHaveTextContent('In the draft');
    expect(rows[0]).toHaveTextContent('1. The shop was sealed on 12.03.2030.');
    expect(rows[1]).toHaveTextContent('Date not in the draft: 21.03.2030');
    expect(rows[1]).toHaveTextContent('In the file');
    expect(rows[2]).toHaveTextContent('Blank left to fill: ____');
  });
  it('says "more often" when the draft holds the value too', async () => {
    show({ file: `${DRAFT}\n4. Again on 12.03.2030.` });
    choose(docx());
    expect(await screen.findByText('Stands more often than in the draft: 12.03.2030')).toBeInTheDocument();
  });
  it('keeps the sentence about proof beside an empty result', async () => {
    show({ file: DRAFT });
    choose(docx());
    expect(await screen.findByText('No changed citation, date, amount or other number and no blank was found. A value moved between table cells, or two values exchanged between lines that were also reworded, may not be found. A changed reference to a paragraph that exists is found only if the rest of its line is the same. A reference that still exists after renumbering is not found. Sums written in words, such as “five thousand rupees”, are compared; other numbers written in words may not be found. Signing lines and lines with only signs are not reported. Headers and footers are not read.')).toBeInTheDocument();
    expect(screen.getByText(/Finding nothing is no proof/)).toBeInTheDocument();
  });
  it('says a file too long to compare was not checked, never that nothing was found', async () => {
    show({ file: Array.from({ length: 100001 }, (_, i) => `${i + 1}. An invented line.`).join('\n') });
    choose(docx());
    expect(await screen.findByRole('alert')).toHaveTextContent('This file is too long to compare here, so nothing was checked.');
    expect(screen.queryByText('No changed citation, date, amount or other number and no blank was found. A value moved between table cells, or two values exchanged between lines that were also reworded, may not be found. A changed reference to a paragraph that exists is found only if the rest of its line is the same. A reference that still exists after renumbering is not found. Sums written in words, such as “five thousand rupees”, are compared; other numbers written in words may not be found. Signing lines and lines with only signs are not reported. Headers and footers are not read.')).not.toBeInTheDocument();
    expect(screen.queryByText(/does not look like this draft/)).not.toBeInTheDocument();
  });
  it('warns when the file does not look like the draft, and when references were not checked', async () => {
    show({ file: 'An invented lease.\nThe rent is due.' });
    choose(docx());
    expect(await screen.findByRole('alert')).toHaveTextContent('This file does not look like this draft.');
    expect(screen.getByText(/References to paragraph numbers were not checked/)).toBeInTheDocument();
  });
  it('words a paragraph reference finding as a reference to check, not as a missing paragraph', async () => {
    const draft = '1. The shop was sealed on 12.03.2030.\n2. The fee was Rs. 500/-.\n3. The seal stands.';
    const file = draft.replace('3. The seal stands.', '3. The rule in para 99 applies.');
    show({ draft, file });
    choose(docx());
    expect(await screen.findByText('Check this paragraph reference: para 99')).toBeInTheDocument();
    expect(screen.queryByText(/No paragraph with this number/)).toBeNull();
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
  it('compares an empty Word file and warns that it does not look like this draft', async () => {
    show({ file: '' });
    choose(docx());
    expect(await screen.findByRole('alert')).toHaveTextContent('This file does not look like this draft.');
  });
  it('clears the report when the draft document it was compared with changes', async () => {
    const readFile = vi.fn(async (): Promise<EditedRead> => ({ text: EDITED }));
    const readDraft = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT }));
    const onClose = vi.fn();
    const props = { readFile, readDraft, comparedWith: 'Stay application', onClose };
    const { rerender } = render(<FinalWordPanel {...props} />);
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (3)' })).toBeInTheDocument();
    rerender(<FinalWordPanel {...props} comparedWith="Affidavit" />);
    await waitFor(() => { expect(screen.queryByRole('heading', { name: 'Look at these places (3)' })).toBeNull(); });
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
    expect(screen.queryByText(/No changed citation/)).toBeNull();
  });
  it('names a paragraph that is not there in words, not by a code', async () => {
    show({ file: `${DRAFT}\n4. The facts of paragraph 99 above are repeated.` });
    choose(docx());
    expect(await screen.findByText('Check this paragraph reference: paragraph 99')).toBeInTheDocument();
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
    expect(await screen.findByRole('heading', { name: 'Look at these places (3)' })).toBeInTheDocument();
  });
  it('clears the report when the draft text changes and asks to check again', async () => {
    const readFile = vi.fn(async (): Promise<EditedRead> => ({ text: EDITED }));
    const onClose = vi.fn();
    const readDraftA = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT }));
    const readDraftB = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT.replace('12.03.2030', '14.03.2030') }));
    const { rerender } = render(<FinalWordPanel readFile={readFile} readDraft={readDraftA} onClose={onClose} />);
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (3)' })).toBeInTheDocument();
    rerender(<FinalWordPanel readFile={readFile} readDraft={readDraftB} onClose={onClose} />);
    await waitFor(() => { expect(screen.queryByRole('heading', { name: 'Look at these places (3)' })).toBeNull(); });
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
  it('reads one line once for a thousand references on it', async () => {
    const line = `4. ${'para 99 '.repeat(1000)}`;
    show({ file: `${DRAFT}\n${line}` });
    const started = performance.now();
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (1000)' })).toBeInTheDocument();
    const elapsed = Math.round(performance.now() - started);
    console.log(`FinalWordPanel with 1,000 references on one line: ${elapsed} ms`);
    expect(elapsed).toBeLessThan(1000);
  }, 30000);
  it('says in its limits that headers and footers are not read', () => {
    show();
    expect(screen.getByText(/Headers and footers are not read/)).toBeInTheDocument();
  });
  it('says in its limits what is still not found', () => {
    show();
    const limits = screen.getByText(/Finding nothing is no proof/);
    expect(limits).toHaveTextContent('A value moved between table cells, or two values exchanged between lines that were also reworded, may not be found, because the Word reader puts each cell on its own line');
    expect(limits).toHaveTextContent('A changed reference to a paragraph that exists is found only if the rest of its line is the same');
    expect(limits).toHaveTextContent('A reference that still exists after renumbering');
    expect(limits).toHaveTextContent('Signing lines and lines with only signs are not reported');
    expect(limits).toHaveTextContent('Sums written in words, such as “five thousand rupees”, are compared');
    expect(limits).toHaveTextContent('other numbers written in words may not be read');
    expect(limits).toHaveTextContent('Headers and footers are not read');
  });
  it('says beside an empty result what is still not found', async () => {
    show({ file: DRAFT });
    choose(docx());
    const none = await screen.findByText(/No changed citation/);
    expect(none).toHaveTextContent('A value moved between table cells, or two values exchanged between lines that were also reworded, may not be found');
    expect(none).toHaveTextContent('A changed reference to a paragraph that exists is found only if the rest of its line is the same');
    expect(none).toHaveTextContent('A reference that still exists after renumbering');
    expect(none).toHaveTextContent('Signing lines and lines with only signs are not reported');
    expect(none).toHaveTextContent('Sums written in words, such as “five thousand rupees”, are compared');
    expect(none).toHaveTextContent('other numbers written in words may not be found');
    expect(none).toHaveTextContent('Headers and footers are not read');
  });
  it('announces the result and its count in a live region after reading', async () => {
    show();
    choose(docx());
    const heading = await screen.findByRole('heading', { name: 'Look at these places (3)' });
    expect(screen.getByRole('status')).toContainElement(heading);
  });
  it('asks about a paragraph reference the sentence leaves open', async () => {
    const cited = [2031, 'SCC', 'OnLine', 'All', 9001].join(' ');
    show({ file: `${DRAFT}\n4. The rule in ${cited} applies, as the facts of para 99 show.` });
    choose(docx());
    expect(await screen.findByText('Is this paragraph in this paper? para 99')).toBeInTheDocument();
  });
  it('shows a Hindi amount inside a long paragraph, centred where it stands', async () => {
    const long = (amount: string) => `1. ${'शब्द '.repeat(120)}शुल्क ${amount} दिया गया।`;
    show({ draft: long('रु. ५,००,०००/-'), file: long('रु. ६,००,०००/-') });
    choose(docx());
    const added = await screen.findByText('Amount not in the draft: रु. ६,००,०००/-');
    const row = added.closest('li')!;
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
    expect(await screen.findByText(/No changed citation/)).toBeInTheDocument();
    slow({ text: EDITED });
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    expect(screen.getByText(/No changed citation/)).toBeInTheDocument();
  });
  it('reads the draft again for each file, and the same file can be chosen twice', async () => {
    const { readDraft } = show();
    choose(docx());
    await screen.findAllByRole('listitem');
    expect(screen.getByLabelText<HTMLInputElement>('Word file (.docx)').value).toBe('');
    choose(docx());
    await waitFor(() => expect(readDraft).toHaveBeenCalledTimes(2));
  });
  it('reads the draft once when five redraws change nothing, and clears on a real draft change', async () => {
    const readFile = vi.fn(async (): Promise<EditedRead> => ({ text: EDITED }));
    const readDraft = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT }));
    const onClose = vi.fn();
    const { rerender } = render(<FinalWordPanel readFile={readFile} readDraft={readDraft} draftKey="d1" onClose={onClose} />);
    choose(docx());
    expect(await screen.findByRole('heading', { name: 'Look at these places (3)' })).toBeInTheDocument();
    const before = readDraft.mock.calls.length;
    for (let i = 0; i < 5; i += 1) {
      rerender(<FinalWordPanel readFile={readFile} readDraft={vi.fn(async (): Promise<DraftRead> => readDraft())} draftKey="d1" onClose={onClose} />);
      await new Promise((resolve) => { setTimeout(resolve, 0); });
    }
    expect(readDraft.mock.calls.length - before).toBeLessThanOrEqual(1);
    expect(screen.getByRole('heading', { name: 'Look at these places (3)' })).toBeInTheDocument();
    const changed = vi.fn(async (): Promise<DraftRead> => ({ text: DRAFT.replace('12.03.2030', '14.03.2030') }));
    rerender(<FinalWordPanel readFile={readFile} readDraft={changed} draftKey="d2" onClose={onClose} />);
    await waitFor(() => { expect(screen.queryByRole('heading', { name: 'Look at these places (3)' })).toBeNull(); });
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
