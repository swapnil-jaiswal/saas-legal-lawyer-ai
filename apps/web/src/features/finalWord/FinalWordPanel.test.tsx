// The screen of the full final Word check: every state, every word of a difference, the list in order, the keys
// that move through it and the Hindi words. Invented words and data only.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PackageParts, Piece, PieceMark, WordCompare, WordItem } from '@arzi/core/wordFull/types';
import type { FileRefusal, FullCheckOutcome, RunFullCheck, SinceDownload } from './fullCheckTypes';
import { FinalWordPanel } from './FinalWordPanel';
import { renderHindi } from '../../i18n/testing';

const PART_KEYS: PackageParts = new Map([['word/document.xml', null]]);

const piece = (kind: Piece['kind'], text: string, mark?: PieceMark): Piece =>
  ({ kind, text, ...(mark === undefined ? {} : { mark }) });

const item = (over: Partial<WordItem> & { index: number }): WordItem => ({
  kind: 'changed',
  part: 'body',
  paragraph: { draft: 1, file: 1 },
  draft: [],
  file: [],
  marks: [],
  ...over,
});

const emptyNotes = (): WordCompare['notes'] => ({
  numberedParagraphs: 0, oldFonts: [], unusedParts: [], counts: [], notText: [], calculatedFields: 0,
});

const compare = (items: WordItem[], over: Partial<WordCompare> = {}): WordCompare => ({
  state: items.length > 0 ? 'differences' : 'none',
  items,
  parts: [],
  couldNot: [],
  matchPercent: 100,
  unlike: false,
  notes: emptyNotes(),
  ...over,
});

const resultOutcome = (result: WordCompare): FullCheckOutcome => ({ kind: 'result', result, ms: 3 });

interface Over {
  edited?: { parts: PackageParts } | { refusal: FileRefusal } | 'throw';
  draft?: { parts: PackageParts } | { refusal: 'no_template' | 'not_read' | 'hidden_name' } | 'throw';
  since?: SinceDownload | 'throw';
  outcome?: FullCheckOutcome | 'throw';
  run?: RunFullCheck;
  comparedWith?: string;
  draftKey?: string;
}

const setup = (over: Over = {}) => {
  const props = {
    readFile: vi.fn(async (_file: File) => {
      if (over.edited === 'throw') throw new Error('broken');
      return over.edited ?? { parts: PART_KEYS };
    }),
    readDraft: vi.fn(async () => {
      if (over.draft === 'throw') throw new Error('broken');
      return over.draft ?? { parts: PART_KEYS };
    }),
    sinceDownload: vi.fn(async (_draft: PackageParts): Promise<SinceDownload> => {
      if (over.since === 'throw') throw new Error('broken');
      return over.since ?? { kind: 'same', at: '2030-12-12T10:00:00.000Z' };
    }),
    run: over.run ?? vi.fn<RunFullCheck>(async () => {
      if (over.outcome === 'throw') throw new Error('broken');
      return over.outcome ?? resultOutcome(compare([]));
    }),
    onClose: vi.fn(),
    ...(over.comparedWith === undefined ? {} : { comparedWith: over.comparedWith }),
    ...(over.draftKey === undefined ? {} : { draftKey: over.draftKey }),
  };
  return { props, ...render(<FinalWordPanel {...props} />) };
};

const docx = (name = 'edited.docx'): File => new File(['x'], name);
const choose = (file: File = docx()): void => {
  fireEvent.change(screen.getByLabelText('Word file (.docx)'), { target: { files: [file] } });
};

const oneItem = (draftText: string, fileText: string, over: Partial<WordItem> = {}): WordItem => item({
  index: 0,
  draft: [piece('text', draftText)],
  file: [piece('text', fileText)],
  ...over,
});

afterEach(cleanup);

describe('FinalWordPanel states', () => {
  it('waits for a file with the title, the intro and the compared line, and has no list yet', () => {
    setup({ comparedWith: 'Stay application' });
    expect(screen.getByRole('heading', { name: 'Check my final Word file' })).toBeInTheDocument();
    expect(screen.getByText(/It is not sent anywhere and not kept/)).toBeInTheDocument();
    expect(screen.getByText('Compared with this draft as the app would write it now')).toBeInTheDocument();
    expect(screen.getByText('This file is set beside the draft document “Stay application”.')).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads both files with a Stop button, and Stop aborts the signal passed to run and offers Check again', async () => {
    let captured: AbortSignal | null = null;
    let answer: (outcome: FullCheckOutcome) => void = () => undefined;
    const run = vi.fn<RunFullCheck>((_draft, _file, options) => {
      captured = options.signal;
      return new Promise<FullCheckOutcome>((resolve) => { answer = resolve; });
    });
    setup({ run });
    choose();
    expect(await screen.findByText('Reading both files…')).toBeInTheDocument();
    const stop = screen.getByRole('button', { name: 'Stop' });
    fireEvent.click(stop);
    expect(captured).not.toBeNull();
    expect((captured as unknown as AbortSignal).aborted).toBe(true);
    expect(screen.getByRole('alert')).toHaveTextContent('The check was stopped.');
    expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument();
    // A late answer of the stopped check changes nothing on the screen.
    answer(resultOutcome(compare([oneItem('old', 'new')])));
    await new Promise((resolve) => { setTimeout(resolve, 10); });
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('The check was stopped.');
  });

  it('checks the same file again from Check again and shows its result', async () => {
    let calls = 0;
    const run = vi.fn<RunFullCheck>(async () => {
      calls += 1;
      if (calls === 1) return { kind: 'stopped' };
      return resultOutcome(compare([oneItem('old', 'new')]));
    });
    setup({ run });
    choose();
    expect(await screen.findByRole('alert')).toHaveTextContent('The check was stopped.');
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText('1 differences, 0 of them small (spaces or quote marks)')).toBeInTheDocument();
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('hands the draft parts, the file parts and the signal to run, and asks the download record about the draft', async () => {
    const run = vi.fn<RunFullCheck>(async () => resultOutcome(compare([])));
    const { props } = setup({ run });
    choose();
    await screen.findByText('No differences: both texts are identical and every part could be read.');
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]![0]).toBe(PART_KEYS);
    expect(props.sinceDownload).toHaveBeenCalledWith(PART_KEYS);
    expect(run.mock.calls[0]![2].signal).toBeInstanceOf(AbortSignal);
  });

  const refusals: readonly [FileRefusal, string][] = [
    ['too_large', 'This file is over the 20 MB limit. Choose a smaller Word file.'],
    ['password', 'This file is locked with a password. Save a copy without the password and choose that.'],
    ['old_doc', 'This is an old .doc file. Open it in Word, save it as .docx and choose it again.'],
    ['pdf', 'The check needs the .docx file, not a PDF.'],
    ['damaged', 'The file is damaged and could not be read.'],
    ['no_document', 'This file has no Word document in it.'],
    ['empty', 'The file has no text.'],
    ['not_read', 'This file could not be read. Save it again in Word as .docx and choose it again.'],
  ];
  it.each(refusals)('says in its own words why a file was refused: %s', async (refusal, words) => {
    setup({ edited: { refusal } });
    choose();
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('says a file that could not be read at all was not read', async () => {
    setup({ edited: 'throw' });
    choose();
    expect(await screen.findByRole('alert')).toHaveTextContent('This file could not be read.');
  });

  it.each([
    ['no_template', 'This draft has no valid court template, so its own file cannot be prepared to compare with.'],
    ['not_read', 'The draft could not be prepared for the comparison. Try again.'],
    ['hidden_name', "A hidden name in the draft was never put back, so the draft's own file cannot be written."],
  ] as const)('says why the draft\'s own file was not written: %s', async (refusal, words) => {
    setup({ draft: { refusal } });
    choose();
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
  });

  it('says a draft that threw could not be prepared', async () => {
    setup({ draft: 'throw' });
    choose();
    expect(await screen.findByRole('alert')).toHaveTextContent('The draft could not be prepared');
  });

  it.each(['could_not', 'throw'] as const)('never claims anything for an outcome that says %s', async (how) => {
    setup({ outcome: how === 'throw' ? 'throw' : { kind: 'could_not' } });
    choose();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not be checked: the check stopped with an error. Nothing is claimed.');
    expect(screen.queryByText(/No differences/)).toBeNull();
  });

  it('says a pair too long to compare is too long and claims nothing', async () => {
    setup({ outcome: { kind: 'too_long' } });
    choose();
    expect(await screen.findByRole('alert')).toHaveTextContent('Too long to compare here.');
    expect(screen.queryByText(/No differences/)).toBeNull();
  });

  it('closes by its button and by Esc', () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Close the check' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });
});

describe('FinalWordPanel result', () => {
  it('shows the none words only when the result says none', async () => {
    setup({ outcome: resultOutcome(compare([], { state: 'none' })) });
    choose();
    expect(await screen.findByText('No differences: both texts are identical and every part could be read.')).toBeInTheDocument();
    expect(screen.queryByText(/differences, 0 of them small/)).toBeNull();
    cleanup();
    setup({ outcome: resultOutcome(compare([], { state: 'differences' })) });
    choose();
    expect(await screen.findByText('0 differences, 0 of them small (spaces or quote marks)')).toBeInTheDocument();
    expect(screen.queryByText(/No differences/)).toBeNull();
  });

  it('counts every difference and how many of them are small', async () => {
    const result = compare([
      oneItem('a', 'b'),
      oneItem('c', 'd', { index: 1, marks: ['small'] }),
      oneItem('e', 'f', { index: 2, marks: ['small', 'date'] }),
    ]);
    setup({ outcome: resultOutcome(result) });
    choose();
    expect(await screen.findByText('3 differences, 2 of them small (spaces or quote marks)')).toBeInTheDocument();
  });

  it('shows every could-not entry above the list, with its side, and never the none words', async () => {
    const result = compare([oneItem('old', 'new')], {
      state: 'could_not',
      couldNot: [
        { reason: 'unknown_part', where: 'word/extra.xml', side: 'file' },
        { reason: 'damaged_part', where: 'word/header1.xml', side: 'draft' },
      ],
    });
    setup({ outcome: resultOutcome(result) });
    choose();
    const fileLine = await screen.findByText('Could not be checked: word/extra.xml (in your file)');
    const draftLine = screen.getByText('Could not be checked: word/header1.xml (in the draft)');
    const list = screen.getByRole('list');
    expect(fileLine.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(draftLine.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/No differences/)).toBeNull();
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  });

  it('shows the download record lines: changed and no_record, and nothing for same', async () => {
    setup({ since: { kind: 'changed', at: '2030-12-12T10:00:00.000Z' }, outcome: resultOutcome(compare([oneItem('old', 'new')])) });
    choose();
    expect(await screen.findByText(
      'The draft changed in the app after the download of 2030-12-12T10:00:00.000Z; those changes show as differences too.',
    )).toBeInTheDocument();
    cleanup();
    setup({ since: { kind: 'no_record' }, outcome: resultOutcome(compare([oneItem('old', 'new')])) });
    choose();
    expect(await screen.findByText(
      "The app has no record of a download since this page was opened, so it can't tell whether the draft changed afterwards.",
    )).toBeInTheDocument();
    cleanup();
    setup({ since: { kind: 'same', at: '2030-12-12T10:00:00.000Z' }, outcome: resultOutcome(compare([oneItem('old', 'new')])) });
    choose();
    await screen.findByRole('list');
    expect(screen.queryByText(/after the download of/)).toBeNull();
    expect(screen.queryByText(/has no record of a download since this page was opened/)).toBeNull();
  });

  it('says nothing was recorded when the download record cannot be asked', async () => {
    setup({ since: 'throw', outcome: resultOutcome(compare([oneItem('old', 'new')])) });
    choose();
    expect(await screen.findByText(/has no record of a download since this page was opened/)).toBeInTheDocument();
  });

  it('shows a file that is not this paper as a banner and its button only, and the list after the button', async () => {
    const result = compare([oneItem('old', 'new')], { unlike: true, matchPercent: 12 });
    setup({ outcome: resultOutcome(result) });
    choose();
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent("This file doesn't look like this draft's paper: only 12% of the words match.");
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByText(/differences, 0 of them small/)).toBeNull();
    expect(screen.queryByText('Not checked: changes of formatting, pictures and the number at which the pages start.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show the differences anyway' }));
    expect(screen.getByRole('list')).toBeInTheDocument();
    expect(screen.getByText('1 differences, 0 of them small (spaces or quote marks)')).toBeInTheDocument();
    expect(screen.getByText('Not checked: changes of formatting, pictures and the number at which the pages start.')).toBeInTheDocument();
  });

  it('renders every item in result order with nothing grouped, sorted or hidden', async () => {
    const items = [
      oneItem('one', 'ONE', { index: 0 }),
      oneItem('two', 'TWO', { index: 1, marks: ['small'] }),
      oneItem('three', 'THREE', { index: 2, paragraph: { draft: 5, file: 5 } }),
      oneItem('four', 'FOUR', { index: 3, part: 'header:1:default' }),
    ];
    setup({ outcome: resultOutcome(compare(items)) });
    choose();
    const rows = await screen.findAllByRole('listitem');
    expect(rows).toHaveLength(4);
    expect(rows[0]).toHaveTextContent('Body, paragraph 1');
    expect(rows[0]).toHaveTextContent('one');
    expect(rows[1]).toHaveTextContent('two');
    expect(within(rows[1]!).getByText('small')).toBeInTheDocument();
    expect(rows[2]).toHaveTextContent('Body, paragraph 5');
    expect(rows[3]).toHaveTextContent('Header 1');
  });

  it('renders three thousand differences in order and stays within the time a screen may take', async () => {
    const items = Array.from({ length: 3000 }, (_, at) => item({
      index: at,
      draft: [piece('text', `draft word ${at}`)],
      file: [piece('text', `file word ${at}`)],
    }));
    setup({ outcome: resultOutcome(compare(items)) });
    const started = performance.now();
    choose();
    const rows = await screen.findAllByRole('listitem', {}, { timeout: 20_000 });
    const elapsed = Math.round(performance.now() - started);
    expect(rows).toHaveLength(3000);
    expect(rows[0]).toHaveTextContent('draft word 0');
    expect(rows[2999]).toHaveTextContent('file word 2999');
    console.log(`FinalWordPanel with 3,000 differences: ${elapsed} ms`);
  }, 60_000);

  it('shows the marks of an item as small chips on top', async () => {
    const marked = oneItem('old', 'new', { marks: ['date', 'amount', 'citation', 'number', 'hidden', 'small'] });
    setup({ outcome: resultOutcome(compare([marked])) });
    choose();
    const row = (await screen.findAllByRole('listitem'))[0]!;
    const chips = within(row).getAllByText(/^(date|amount|citation|number|hidden|small)$/);
    expect(chips.map((chip) => chip.textContent)).toEqual(['date', 'amount', 'citation', 'number', 'hidden', 'small']);
  });

  it('shows a tab, a no-break space, a joiner, a line break, a page break and each space of a small difference as words', async () => {
    const result = compare([
      item({
        index: 0,
        marks: ['small'],
        draft: [piece('text', 'a\u00a0b\u200dc'), piece('text', 'd e'), piece('tab', ''), piece('line_break', ''), piece('page_break', '')],
        file: [piece('text', 'x')],
      }),
    ]);
    setup({ outcome: resultOutcome(result) });
    choose();
    const row = (await screen.findAllByRole('listitem'))[0]!;
    for (const word of ['[no-break space]', '[joiner]', '[space]', '[tab]', '[line break]', '[page break]']) {
      expect(within(row).getByText(word)).toBeInTheDocument();
    }
  });

  it('shows the words of a tracked deletion, an insertion, hidden text, a comment, a number, a field and a part', async () => {
    const items: WordItem[] = [
      item({ index: 0, kind: 'tracked_deleted', draft: [piece('text', 'gone', { tracked: 'deleted' })] }),
      item({ index: 1, kind: 'tracked_inserted', file: [piece('text', 'fresh', { tracked: 'inserted' })] }),
      item({ index: 2, draft: [piece('text', 'dark', { hidden: true })], file: [piece('text', 'light')] }),
      item({ index: 3, kind: 'comment', part: 'comments', inside: { kind: 'comment', id: '4' }, anchoredTo: 'the fee',
        file: [piece('text', 'note words')] }),
      item({ index: 4, kind: 'number_added', draft: [piece('paragraph_end', '\n', { numbered: true })] }),
      item({ index: 5, kind: 'number_removed', file: [piece('paragraph_end', '\n')] }),
      item({ index: 6, kind: 'field_changed', part: 'footer:1:default',
        fields: {
          draft: { instruction: ' REF a ', code: 'REF', calculated: false },
          file: { instruction: ' REF b ', code: 'REF', calculated: false },
        } }),
      item({ index: 7, kind: 'part_added', part: 'header:2:default', file: [piece('text', 'whole part')] }),
      item({ index: 8, kind: 'part_removed', part: 'footer:2:default', draft: [piece('text', 'gone part')] }),
      item({ index: 9, part: 'footnotes', inside: { kind: 'note', id: '3' }, draft: [piece('text', 'n1')], file: [piece('text', 'n2')] }),
      item({ index: 10, part: 'endnotes', inside: { kind: 'note', id: '8' }, draft: [piece('text', 'e1')], file: [piece('text', 'e2')] }),
      item({ index: 11, inside: { kind: 'box', id: '2' }, draft: [piece('text', 'b1')], file: [piece('text', 'b2')] }),
    ];
    setup({ outcome: resultOutcome(compare(items)) });
    choose();
    const rows = await screen.findAllByRole('listitem');
    expect(rows).toHaveLength(12);
    expect(rows[0]).toHaveTextContent('marked as deleted in Word');
    expect(rows[1]).toHaveTextContent('inserted in Word (tracked)');
    expect(rows[2]).toHaveTextContent('hidden in Word');
    expect(rows[3]).toHaveTextContent('Comment 4');
    expect(rows[3]).toHaveTextContent('comment on “the fee”');
    expect(rows[4]).toHaveTextContent('automatic number added');
    expect(rows[5]).toHaveTextContent('automatic number removed');
    expect(rows[6]).toHaveTextContent('Footer 1');
    expect(rows[6]).toHaveTextContent('field changed: REF a → REF b');
    expect(rows[7]).toHaveTextContent('Header 2');
    expect(rows[7]).toHaveTextContent('part added');
    expect(rows[8]).toHaveTextContent('part removed');
    expect(rows[9]).toHaveTextContent('Footnote 3');
    expect(rows[10]).toHaveTextContent('Endnote 8');
    expect(rows[11]).toHaveTextContent('Text box 2');
  });

  it('shows old beside new with a few words of context from the equal stretches around the difference', async () => {
    const before = Array.from({ length: 10 }, (_, at) => `before${at}`).join(' ');
    const after = Array.from({ length: 10 }, (_, at) => `after${at}`).join(' ');
    const changed = oneItem('the old fee', 'the new fee');
    const result = compare([changed], {
      parts: [{
        key: 'body',
        stretches: [
          { same: true, draft: [piece('text', before)], file: [piece('text', before)] },
          { same: false, item: 0 },
          { same: true, draft: [piece('text', after)], file: [piece('text', after)] },
        ],
      }],
    });
    setup({ outcome: resultOutcome(result) });
    choose();
    const row = (await screen.findAllByRole('listitem'))[0]!;
    expect(within(row).getByText('In the draft')).toBeInTheDocument();
    expect(within(row).getByText('In your file')).toBeInTheDocument();
    expect(row).toHaveTextContent('… before2 before3 before4 before5 before6 before7 before8 before9');
    expect(row).toHaveTextContent('after0 after1 after2 after3 after4 after5 after6 after7 …');
    const removed = within(row).getByText('the old fee').closest('.final-word__removed');
    expect(removed).not.toBeNull();
    const added = within(row).getByText('the new fee').closest('.final-word__added');
    expect(added).not.toBeNull();
  });

  it('always says what is not checked and that a moved paragraph shows as removed and added', async () => {
    setup({ outcome: resultOutcome(compare([oneItem('old', 'new')])) });
    choose();
    expect(await screen.findByText('Not checked: changes of formatting, pictures and the number at which the pages start.')).toBeInTheDocument();
    expect(screen.getByText('A paragraph that was moved shows as removed in one place and added in another.')).toBeInTheDocument();
  });

  it('shows the numbering, old font, calculated field and unused part lines when they apply', async () => {
    const result = compare([oneItem('old', 'new')], {
      notes: {
        numberedParagraphs: 4,
        oldFonts: ['Shusha'],
        unusedParts: ['word/header9.xml'],
        counts: [],
        notText: [],
        calculatedFields: 3,
      },
    });
    setup({ outcome: resultOutcome(result) });
    choose();
    expect(await screen.findByText('The form and the start of the automatic numbers of 4 paragraphs are compared; the running number is not.')).toBeInTheDocument();
    expect(screen.getByText('Text in the old Hindi font Shusha is compared letter by letter as typed, not as Hindi.')).toBeInTheDocument();
    expect(screen.getByText('3 page numbers were read, not compared.')).toBeInTheDocument();
    expect(screen.getByText('word/header9.xml: not used in the document')).toBeInTheDocument();
  });

  it('shows none of those lines when they do not apply', async () => {
    setup({ outcome: resultOutcome(compare([oneItem('old', 'new')])) });
    choose();
    await screen.findByRole('list');
    expect(screen.queryByText(/automatic numbers of/)).toBeNull();
    expect(screen.queryByText(/old Hindi font/)).toBeNull();
    expect(screen.queryByText(/calculated fields were read/)).toBeNull();
    expect(screen.queryByText(/not used in the document/)).toBeNull();
  });

  it('keeps what was read in a closed details list with every part count and the not-text parts', async () => {
    const result = compare([oneItem('old', 'new')], {
      notes: {
        numberedParagraphs: 0,
        oldFonts: [],
        unusedParts: [],
        counts: [
          { side: 'draft', key: 'body', path: 'word/document.xml', count: { total: 120, read: 120, layout: 0, instructions: 0, alternateCopies: 0, raw: 120 } },
          { side: 'file', key: 'body', path: 'word/document.xml', count: { total: 118, read: 118, layout: 0, instructions: 0, alternateCopies: 0, raw: 118 } },
        ],
        notText: ['word/styles.xml', 'docProps/core.xml'],
        calculatedFields: 0,
      },
    });
    setup({ outcome: resultOutcome(result) });
    choose();
    const summary = await screen.findByText('What was read');
    const details = summary.closest('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    expect(screen.getByText('Read in full: word/document.xml (in the draft), characters: 120')).toBeInTheDocument();
    expect(screen.getByText('Read in full: word/document.xml (in your file), characters: 118')).toBeInTheDocument();
    expect(screen.getByText('Not text of the paper (not compared): word/styles.xml, docProps/core.xml')).toBeInTheDocument();
  });
});

describe('FinalWordPanel moving through the differences', () => {
  const three = (): WordCompare => compare([
    oneItem('a', 'A', { index: 0, paragraph: { draft: 1, file: 1 } }),
    oneItem('b', 'B', { index: 1, paragraph: { draft: 2, file: 2 } }),
    oneItem('c', 'C', { index: 2, paragraph: { draft: 3, file: 3 } }),
  ]);

  it('moves with Next and Previous, focuses the item and says its place as i of n', async () => {
    setup({ outcome: resultOutcome(three()) });
    choose();
    const rows = await screen.findAllByRole('listitem');
    const live = screen.getByRole('status');
    const next = screen.getByRole('button', { name: 'Next difference' });
    const previous = screen.getByRole('button', { name: 'Previous difference' });
    fireEvent.click(next);
    expect(rows[0]).toHaveFocus();
    expect(live).toHaveTextContent('Body, paragraph 1');
    expect(live).toHaveTextContent('1 of 3');
    fireEvent.click(next);
    expect(rows[1]).toHaveFocus();
    expect(live).toHaveTextContent('2 of 3');
    fireEvent.click(previous);
    expect(rows[0]).toHaveFocus();
    expect(live).toHaveTextContent('1 of 3');
    fireEvent.click(previous);
    expect(rows[2]).toHaveFocus();
    expect(live).toHaveTextContent('3 of 3');
  });

  it('moves with the N and P keys, and not while the focus is in a field', async () => {
    setup({ outcome: resultOutcome(three()) });
    choose();
    const rows = await screen.findAllByRole('listitem');
    const live = screen.getByRole('status');
    const fileBox = screen.getByLabelText('Word file (.docx)');
    fileBox.focus();
    fireEvent.keyDown(fileBox, { key: 'n' });
    expect(live).toHaveTextContent('');
    fireEvent.keyDown(document, { key: 'n' });
    expect(rows[0]).toHaveFocus();
    expect(live).toHaveTextContent('1 of 3');
    fireEvent.keyDown(document, { key: 'n' });
    expect(rows[1]).toHaveFocus();
    expect(live).toHaveTextContent('2 of 3');
    fireEvent.keyDown(document, { key: 'p' });
    expect(rows[0]).toHaveFocus();
    expect(live).toHaveTextContent('1 of 3');
  });

  it('scrolls the focused item into the middle of the screen', async () => {
    setup({ outcome: resultOutcome(three()) });
    choose();
    const rows = await screen.findAllByRole('listitem');
    const scroll = vi.fn();
    Object.defineProperty(rows[1]!, 'scrollIntoView', { value: scroll, configurable: true });
    fireEvent.click(screen.getByRole('button', { name: 'Next difference' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next difference' }));
    expect(scroll).toHaveBeenCalledWith({ block: 'center' });
  });

  it('has no navigation buttons when there are no differences', async () => {
    setup({ outcome: resultOutcome(compare([], { state: 'none' })) });
    choose();
    await screen.findByText(/No differences/);
    expect(screen.queryByRole('button', { name: 'Next difference' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Previous difference' })).toBeNull();
  });
});

describe('FinalWordPanel and the draft it belongs to', () => {
  it('clears the result and asks to check again when the draft text changed', async () => {
    const { props, rerender } = setup({ draftKey: 'd1', outcome: resultOutcome(compare([oneItem('old', 'new')])) });
    choose();
    await screen.findByRole('list');
    rerender(<FinalWordPanel {...props} draftKey="d2" />);
    await waitFor(() => { expect(screen.queryByRole('list')).toBeNull(); });
    expect(screen.getByText('The draft changed. Check the file again.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the result over redraws that change nothing', async () => {
    const { props, rerender } = setup({ draftKey: 'd1', outcome: resultOutcome(compare([oneItem('old', 'new')])) });
    choose();
    await screen.findByRole('list');
    rerender(<FinalWordPanel {...props} draftKey="d1" />);
    rerender(<FinalWordPanel {...props} draftKey="d1" />);
    expect(screen.getByRole('list')).toBeInTheDocument();
    expect(screen.queryByText('The draft changed. Check the file again.')).toBeNull();
  });

  it('clears the result when the document it is compared with changed and says nothing about the draft', async () => {
    const { props, rerender } = setup({ comparedWith: 'Stay application', draftKey: 'd1', outcome: resultOutcome(compare([oneItem('old', 'new')])) });
    choose();
    await screen.findByRole('list');
    rerender(<FinalWordPanel {...props} comparedWith="Affidavit" />);
    await waitFor(() => { expect(screen.queryByRole('list')).toBeNull(); });
    expect(screen.queryByText('The draft changed. Check the file again.')).toBeNull();
  });

  it('shows only the answer of the file chosen last', async () => {
    let releaseFirst: (edited: { parts: PackageParts }) => void = () => undefined;
    let firstWaiting: Promise<{ parts: PackageParts }> | null = null;
    const run = vi.fn<RunFullCheck>(async () => resultOutcome(compare([oneItem('second', 'SECOND')])));
    const props = setup({ run }).props;
    props.readFile.mockImplementation((file: File) => {
      if (file.name === 'first.docx') {
        firstWaiting = new Promise<{ parts: PackageParts }>((resolve) => { releaseFirst = resolve; });
        return firstWaiting;
      }
      return Promise.resolve({ parts: PART_KEYS });
    });
    choose(docx('first.docx'));
    choose(docx('second.docx'));
    expect(await screen.findByText('second')).toBeInTheDocument();
    releaseFirst({ parts: PART_KEYS });
    await firstWaiting;
    await new Promise((resolve) => { setTimeout(resolve, 10); });
    expect(screen.getByText('second')).toBeInTheDocument();
    expect(screen.queryByText('first')).toBeNull();
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('FinalWordPanel in Hindi', () => {
  it('reads the result and the labels in Hindi', async () => {
    const result = compare([
      oneItem('old', 'new', { marks: ['small'] }),
    ], {
      notes: { numberedParagraphs: 2, oldFonts: ['Shusha'], unusedParts: [], counts: [], notText: [], calculatedFields: 1 },
    });
    const props = {
      readFile: vi.fn(async () => ({ parts: PART_KEYS })),
      readDraft: vi.fn(async () => ({ parts: PART_KEYS })),
      sinceDownload: vi.fn(async (): Promise<SinceDownload> => ({ kind: 'changed', at: '10:00' })),
      run: vi.fn<RunFullCheck>(async () => resultOutcome(result)),
      onClose: vi.fn(),
    };
    renderHindi(<FinalWordPanel {...props} />);
    expect(screen.getByRole('heading', { name: 'मेरी अंतिम Word फ़ाइल जाँचें' })).toBeInTheDocument();
    expect(screen.getByText('इस ड्राफ़्ट से मिलाया गया, जैसा ऐप इसे अभी लिखेगा')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Word फ़ाइल (.docx)'), { target: { files: [docx()] } });
    expect(await screen.findByText('1 अंतर, इनमें 1 छोटे (रिक्त स्थान या उद्धरण चिह्न)')).toBeInTheDocument();
    expect(screen.getByText('ड्राफ़्ट में')).toBeInTheDocument();
    expect(screen.getByText('आपकी फ़ाइल में')).toBeInTheDocument();
    expect(screen.getByText('छोटा')).toBeInTheDocument();
    expect(screen.getByText('जाँचा नहीं गया: फ़ॉर्मैटिंग, चित्रों और पृष्ठ संख्या की शुरुआत के बदलाव।')).toBeInTheDocument();
    expect(screen.getByText('2 अनुच्छेदों की स्वचालित संख्याओं का रूप और शुरुआत मिलाई जाती है; चलने वाली संख्या नहीं मिलाई जाती।')).toBeInTheDocument();
    expect(screen.getByText('1 पृष्ठ संख्याएँ पढ़ी गईं, मिलाई नहीं गईं।')).toBeInTheDocument();
    const next = screen.getByRole('button', { name: 'अगला अंतर' });
    fireEvent.click(next);
    expect(screen.getByRole('status')).toHaveTextContent('1 में से 1');
    expect(screen.queryByText('In the draft')).toBeNull();
  });

  it('reads the reading line and the stop button in Hindi', async () => {
    const props = {
      readFile: vi.fn(async () => ({ parts: PART_KEYS })),
      readDraft: vi.fn(async () => ({ parts: PART_KEYS })),
      sinceDownload: vi.fn(async (): Promise<SinceDownload> => ({ kind: 'same', at: '' })),
      run: vi.fn<RunFullCheck>(() => new Promise<FullCheckOutcome>(() => undefined)),
      onClose: vi.fn(),
    };
    renderHindi(<FinalWordPanel {...props} />);
    fireEvent.change(screen.getByLabelText('Word फ़ाइल (.docx)'), { target: { files: [docx()] } });
    expect(await screen.findByText('दोनों फ़ाइलें पढ़ी जा रही हैं…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'रोकें' })).toBeInTheDocument();
  });
});

describe('the pieces helper words are never English keys', () => {
  it('shows no key name on the screen', async () => {
    const result = compare([
      item({ index: 0, kind: 'comment', part: 'comments', inside: { kind: 'comment', id: '1' }, anchoredTo: 'x', file: [piece('text', 'y')] }),
    ], { unlike: false });
    const props = {
      readFile: vi.fn(async () => ({ parts: PART_KEYS })),
      readDraft: vi.fn(async () => ({ parts: PART_KEYS })),
      sinceDownload: vi.fn(async (): Promise<SinceDownload> => ({ kind: 'no_record' })),
      run: vi.fn<RunFullCheck>(async () => resultOutcome(result)),
      onClose: vi.fn(),
    };
    render(<FinalWordPanel {...props} />);
    choose();
    await screen.findByRole('list');
    expect(document.body.textContent).not.toMatch(/final_word\./);
  });
});
