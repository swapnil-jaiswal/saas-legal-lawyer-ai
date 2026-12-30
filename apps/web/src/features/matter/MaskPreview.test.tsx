// Expects export MaskPreview: React component taking MaskPreviewProps (apps/web/src/contract.ts) from './MaskPreview'.
// Labels: a region named "Masked text" whose text is exactly preview.masked, with every span in a <mark> element;
// buttons "Confirm and send" and "Cancel" and, per suggested name, "Add <name> to register"; a list
// named "Warnings" with one item per warning reading "Phone number" or "Aadhaar-like number" (never the digits);
// unmasked hits make the text "Names not masked" appear. After "Add … to register" the preview is stale and is made
// again by itself: "Confirm and send" stays disabled until a new preview prop arrives, and "Try again" is offered
// only while the same stale preview stays. Under the masked text a section "Hide another word" holds a
// labelled box ("Word or name to hide") and "Hide this word"; a selection in the masked text fills the box, a problem comes
// back as one sentence in an alert, and a word hidden now is said in words. "Words you hid" offers "Show again" per
// word, and "Places and offices found in the text" offers "Hide <name>" per place.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { MaskPreviewProps } from '../../contract';
import type { MaskPreview as Preview } from '@arzi/core/masking';
import type { HideProblem } from '@arzi/core/hiddenWords';
import type { HideNamePartProps, NamedParty } from './MaskPreview';

const modPath = './MaskPreview';
const { MaskPreview } = (await import(/* @vite-ignore */ modPath)) as
  { MaskPreview: ComponentType<MaskPreviewProps & HideNamePartProps> };

const phone = ['98', '765', '43210'].join('');
const head = 'Order against ';
const tok1 = '[[PARTY_1]]';
const mid = ' and ';
const tok2 = '[[PARTY_2]]';
const masked = `${head}${tok1}${mid}${tok2}; contact ${phone}.`;
const s1 = head.length;
const s2 = s1 + tok1.length + mid.length;
const preview: Preview = { masked, spans: [{ start: s1, end: s1 + tok1.length, token: tok1 }, { start: s2, end: s2 + tok2.length, token: tok2 }],
  unmaskedHits: [], warnings: [] };

const MIREL: NamedParty = { id: 'pb', name: 'Mirel Tandakar', aliases: [] };
const ROVAN: NamedParty = { id: 'pe', name: 'Rovan Tandakar', aliases: [] };
const QUIL: NamedParty = { id: 'pa', name: 'Zorvan Quillfeather', aliases: [] };

function setup(over: Partial<MaskPreviewProps & HideNamePartProps> = {}) {
  const props: MaskPreviewProps & HideNamePartProps = { preview, suggestedNotInRegister: [], onConfirm: vi.fn(), onCancel: vi.fn(),
    onAddName: vi.fn(), onRefresh: vi.fn(), visibleParts: [], parties: [], onHidePart: vi.fn(),
    suggestedPlaces: [], hiddenWords: [], onHideWord: vi.fn(() => null), onShowWord: vi.fn(), ...over };
  const view = render(<MaskPreview {...props} />);
  return { props, view };
}
const confirmBtn = () => screen.getByRole('button', { name: 'Confirm and send' });

describe('MaskPreview', () => {
  it('renders the masked string exactly', () => {
    setup();
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent).toBe(masked);
  });

  it('highlights each span at its offsets', () => {
    setup();
    const marks = screen.getByRole('region', { name: 'Masked text' }).querySelectorAll('mark');
    expect([...marks].map((m) => m.textContent)).toEqual([tok1, tok2]);
  });

  it('confirms and cancels', async () => {
    const { props } = setup();
    await userEvent.click(confirmBtn());
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  it('unmasked hits disable confirm', async () => {
    const { props } = setup({ preview: { ...preview, unmaskedHits: ['Zorvan Quillfeather'] } });
    expect(confirmBtn()).toBeDisabled();
    expect(screen.getByText(/names not masked/i)).toBeInTheDocument();
    await userEvent.click(confirmBtn());
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('warnings name the number type, never the number', () => {
    setup({ preview: { ...preview, warnings: ['phone', 'aadhaar_like'] } });
    const items = within(screen.getByRole('list', { name: 'Warnings' })).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([expect.stringMatching(/phone number/i), expect.stringMatching(/aadhaar-like number/i)]);
    for (const i of items) expect(i.textContent).not.toMatch(/\d{4}/);
  });

  it('adding a suggested name makes the preview stale until a new one arrives', async () => {
    const { props, view } = setup({ suggestedNotInRegister: ['Mirel Tandakar'] });
    await userEvent.click(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' }));
    expect(props.onAddName).toHaveBeenCalledWith('Mirel Tandakar');
    expect(confirmBtn()).toBeDisabled();
    // The preview is made again by itself: no button has to be pressed for the usual case.
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
    view.rerender(<MaskPreview {...props} suggestedNotInRegister={[]} preview={{ ...preview, masked: `${masked} ` }} />);
    expect(confirmBtn()).toBeEnabled();
  });

  it('makes the preview again by itself when it is out of date, and offers Try again only when that fails', async () => {
    const { props, view } = setup({ suggestedNotInRegister: ['Mirel Tandakar'] });
    await userEvent.click(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' }));
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Refresh preview' })).toBeNull();
    expect(confirmBtn()).toBeDisabled();
    // The same out-of-date preview is still here after the automatic try: a plain retry is offered.
    const again = screen.getByRole('button', { name: 'Try again' });
    expect(again.className).toContain('btn-quiet');
    await userEvent.click(again);
    expect(props.onRefresh).toHaveBeenCalledTimes(2);
    view.rerender(<MaskPreview {...props} suggestedNotInRegister={[]} preview={{ ...preview, masked: `${masked} ` }} />);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(confirmBtn()).toBeEnabled();
  });

  it('says to press Try again, not that the preview is being made, once the automatic try has not cleared it', async () => {
    const { props, view } = setup({ suggestedNotInRegister: ['Mirel Tandakar'] });
    await userEvent.click(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' }));
    expect(props.onRefresh).toHaveBeenCalledTimes(1);
    // onRefresh only cleared a flag: the same preview is still here, so the line names the button to press.
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    const line = screen.getByText('The register changed after this preview was made. Press Try again before sending.');
    expect(line).toHaveAttribute('role', 'status');
    expect(screen.queryByText(/Making the preview again/)).toBeNull();
    view.rerender(<MaskPreview {...props} suggestedNotInRegister={[]} preview={{ ...preview, masked: `${masked} ` }} />);
    expect(screen.queryByText(/Press Try again/)).toBeNull();
    expect(confirmBtn()).toBeEnabled();
  });

  it('opens with the line that tells the exact text apart from the readable view', () => {
    setup();
    const intro = screen.getByText(/Only the exact text below is sent\./);
    expect(intro.textContent).toBe("This text is sent through Arzi's server to the drafting model. Only the exact text "
      + 'below is sent. The readable view names each mask by role. Check for any names still visible.');
    expect(screen.queryByText(/Only the text below will be sent/)).toBeNull();
  });

  it('reads each masked token as its party role and number with a brass outline, and keeps the exact text beside it', () => {
    setup({
      parties: [
        { id: 'pa', name: 'Zorvan Quillfeather', aliases: [], role: 'petitioner', order: 1 },
        { id: 'pb', name: 'Mirel Tandakar', aliases: [], role: 'respondent', order: 2 },
        { id: 'pc', name: 'Rovan Tandakar', aliases: [], role: 'petitioner', order: 3 },
      ],
    });
    const readable = screen.getByRole('region', { name: 'Readable view' });
    const chips = within(readable).getAllByText(/^(Petitioner|Respondent) \d$/);
    expect(chips.map((chip) => chip.textContent)).toEqual(['Petitioner 1', 'Respondent 1']);
    expect(chips[0]).toHaveAttribute('data-token', '[[PARTY_1]]');
    expect(chips[0]?.getAttribute('style')).toContain('1px solid var(--brass)');
    expect(readable.textContent).toBe(`Order against Petitioner 1 and Respondent 1; contact ${phone}.`);
    // The exact outgoing text stays visible beside the readable view: 18 px on 28 px, tokens navy on pale blue.
    const exact = screen.getByRole('region', { name: 'Masked text' });
    expect(exact.textContent).toBe(masked);
    expect(exact).toHaveStyle({ fontSize: '18px', lineHeight: '28px' });
    const marks = exact.querySelectorAll('mark');
    expect([...marks].map((mark) => mark.textContent)).toEqual([tok1, tok2]);
    expect(marks[0]?.className).toContain('mask-token');
  });

  it('keeps the Confirm row fixed at the bottom of the sheet', () => {
    setup();
    const row = confirmBtn().parentElement as HTMLElement;
    expect(row).toHaveStyle({ position: 'sticky', bottom: '0px' });
  });

  it('reads a mark with no role word as a hidden name with what the register knows, never raw code', () => {
    const marked: Preview = { masked: 'Order against [[PARTY_1]] and [[PARTY_3]].', spans: [], unmaskedHits: [], warnings: [] };
    setup({
      preview: marked,
      parties: [
        { id: 'pa', name: 'Zorvan Quillfeather', aliases: [], role: 'petitioner', order: 1, roleChosen: false },
        { id: 'pb', name: 'Mirel Tandakar', aliases: [], role: 'respondent', order: 2 },
      ],
    });
    const readable = screen.getByRole('region', { name: 'Readable view' });
    expect(readable.textContent).toBe('Order against Hidden name 1 (Petitioner) and Hidden name 3 (not in Parties).');
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent)
      .toBe('Order against [[PARTY_1]] and [[PARTY_3]].');
  });

  it('reads a party mark in another case, with spaces or Devanagari digits as a hidden name, never raw code', () => {
    const marked: Preview = { masked: 'Order against [[ party_1 ]] and [[PARTY_२]].', spans: [], unmaskedHits: [], warnings: [] };
    setup({
      preview: marked,
      parties: [{ id: 'pa', name: 'Zorvan Quillfeather', aliases: [], role: 'petitioner', order: 1 }],
    });
    const readable = screen.getByRole('region', { name: 'Readable view' });
    expect(readable.textContent).toBe('Order against Hidden name 1 (Petitioner) and Hidden name 2 (not in Parties).');
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent)
      .toBe('Order against [[ party_1 ]] and [[PARTY_२]].');
  });

  it('reads a single-bracketed or bare mark as a hidden name, never raw code', () => {
    const marked: Preview = {
      masked: 'Order against [PARTY_1] and PARTY_1 and party_2.', spans: [], unmaskedHits: [], warnings: [],
    };
    setup({
      preview: marked,
      parties: [{ id: 'pa', name: 'Zorvan Quillfeather', aliases: [], role: 'petitioner', order: 1 }],
    });
    const readable = screen.getByRole('region', { name: 'Readable view' });
    expect(readable.textContent).toBe(
      'Order against Hidden name 1 (Petitioner) and Hidden name 1 (Petitioner) and Hidden name 2 (not in Parties).');
  });

  // Decision: the names not yet settled stand above the Confirm button, where the advocate can act on them.
  it('stands the possible names above the Confirm button', () => {
    setup({ suggestedNotInRegister: ['Mirel Tandakar'] });
    const heading = screen.getByRole('heading', { level: 3, name: 'Possible names, please check' });
    expect(heading.compareDocumentPosition(confirmBtn()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // Decision 6.10: the heading over the names found in the text says they are possible names to check.
  it('heads the names found in the text as possible names, please check', () => {
    setup({ suggestedNotInRegister: ['Mirel Tandakar'] });
    expect(screen.getByRole('heading', { level: 3, name: 'Possible names, please check' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Names found in the text' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' })).toBeInTheDocument();
  });
});

describe('MaskPreview: a part of a name that is still visible', () => {
  const TAND = { partyId: 'pb', word: 'Tandakar' };

  it('names the word and offers one Hide button for it', () => {
    setup({ visibleParts: [TAND], parties: [MIREL] });
    expect(screen.getByText(/Part of a party's name is still visible: Tandakar\./)).toBeInTheDocument();
    expect(screen.getByText(/Press Hide to add it as another name of that party\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide Tandakar' })).toBeInTheDocument();
  });

  it('draws nothing when every name is masked', () => {
    setup();
    // The hide box's own "Hide this word" is always there; no button names a word of a party.
    expect(screen.queryByRole('button', { name: /^Hide (?!this word$)/ })).toBeNull();
    expect(screen.queryByText(/Part of a party's name is still visible/)).toBeNull();
  });

  it('hides the word through the register and sends the text once the advocate ticks that it was checked', async () => {
    const { props } = setup({ visibleParts: [TAND], parties: [MIREL] });
    await userEvent.click(screen.getByRole('button', { name: 'Hide Tandakar' }));
    expect(props.onHidePart).toHaveBeenCalledWith('pb', 'Tandakar');
    expect(confirmBtn()).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: 'I have checked this' }));
    expect(confirmBtn()).toBeEnabled();
    await userEvent.click(confirmBtn());
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('announces the notice and answers the keyboard', async () => {
    const { props } = setup({ visibleParts: [TAND], parties: [MIREL] });
    expect(within(screen.getByRole('region', { name: 'Masked text' }).closest('.card') as HTMLElement)
      .getByRole('status').textContent).toContain('Tandakar');
    const hide = screen.getByRole('button', { name: 'Hide Tandakar' });
    hide.focus();
    await userEvent.keyboard('{Enter}');
    expect(props.onHidePart).toHaveBeenCalledWith('pb', 'Tandakar');
  });

  it('keeps the focus in the notice once the word is hidden', async () => {
    const { props, view } = setup({ visibleParts: [TAND], parties: [MIREL] });
    await userEvent.click(screen.getByRole('button', { name: 'Hide Tandakar' }));
    view.rerender(<MaskPreview {...props} visibleParts={[]} />);
    expect(screen.queryByRole('button', { name: 'Hide Tandakar' })).toBeNull();
    const said = screen.getByText(/Tandakar is now hidden/);
    expect(document.activeElement).toBe(said);
  });

  it('never picks between two parties that hold the same word', async () => {
    const { props } = setup({ visibleParts: [TAND, { partyId: 'pe', word: 'Tandakar' }], parties: [MIREL, ROVAN] });
    await userEvent.click(screen.getByRole('button', { name: 'Hide Tandakar for one party' }));
    expect(props.onHidePart).not.toHaveBeenCalled();
    const choice = screen.getByRole('group', { name: 'Which party has Tandakar' });
    expect(choice.textContent).toContain('More than one party has the word Tandakar: Mirel Tandakar, Rovan Tandakar.');
    await userEvent.click(within(choice).getByRole('button', { name: 'Add to Rovan Tandakar' }));
    expect(props.onHidePart).toHaveBeenCalledWith('pe', 'Tandakar');
    expect(props.onHidePart).toHaveBeenCalledTimes(1);
  });

  it('names each word once even when a party has it twice', () => {
    setup({ visibleParts: [TAND, TAND, { partyId: 'pa', word: 'Quillfeather' }], parties: [MIREL, QUIL] });
    expect(screen.getAllByRole('button', { name: /^Hide (?!this word$)/ })).toHaveLength(2);
    expect(screen.getByText(/Parts of a party's names are still visible: Tandakar, Quillfeather\./)).toBeInTheDocument();
  });
});

describe('MaskPreview: a word of their own to hide', () => {
  const ZENT = 'Zentapur school';
  const wordBox = () => screen.getByLabelText('Word or name to hide') as HTMLInputElement;
  const hideIt = () => screen.getByRole('button', { name: 'Hide this word' });
  const maskedText = () => screen.getByRole('region', { name: 'Masked text' }) as HTMLElement;
  // The box's own section, so its status is told apart from the one that says the preview is stale.
  const hideBox = () => screen.getByRole('heading', { name: 'Hide another word' }).closest('section') as HTMLElement;
  const said = () => within(hideBox()).getByRole('status').textContent;

  it('holds one labelled box and one button under the masked text', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Hide another word' })).toBeInTheDocument();
    expect(wordBox().value).toBe('');
    expect(hideIt()).toBeInTheDocument();
  });

  it('fills the box from a selection in the masked text and presses nothing', () => {
    const { props } = setup();
    const chosen = `  ${tok1}\n  ${ZENT}  `;
    const spy = vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => chosen } as unknown as Selection);
    fireEvent.mouseUp(maskedText());
    expect(wordBox().value).toBe(ZENT);
    fireEvent.touchEnd(maskedText());
    expect(wordBox().value).toBe(ZENT);
    expect(props.onHideWord).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('leaves the box alone when the selection was only a token', () => {
    setup();
    const spy = vi.spyOn(window, 'getSelection').mockReturnValue({ toString: () => ` ${tok2} ` } as unknown as Selection);
    fireEvent.mouseUp(maskedText());
    expect(wordBox().value).toBe('');
    spy.mockRestore();
  });

  it('says what stopped it, one sentence per problem, beside the box', async () => {
    const cases: [HideProblem, string][] = [
      ['too_short', 'A word to hide needs at least two letters.'],
      ['common_word', 'That is a common word and hiding it would hide it everywhere in your text.'],
      ['already_hidden', 'That word is already hidden.'],
      ['looks_like_code', 'That looks like a number or a code, so hiding it would change figures in the text.'],
    ];
    for (const [problem, sentence] of cases) {
      const onHideWord = vi.fn(() => problem);
      const { view } = setup({ onHideWord });
      await userEvent.type(wordBox(), 'Zentapur');
      await userEvent.click(hideIt());
      expect(onHideWord).toHaveBeenCalledWith('Zentapur');
      expect(screen.getByRole('alert').textContent).toBe(sentence);
      expect(wordBox().value).toBe('Zentapur'); // the words are kept, so they can be corrected
      view.unmount();
    }
  });

  it('says the word is hidden now, clears the box and keeps the focus in it', async () => {
    const onHideWord = vi.fn(() => null);
    setup({ onHideWord });
    await userEvent.type(wordBox(), 'contact');
    await userEvent.click(hideIt());
    expect(onHideWord).toHaveBeenCalledWith('contact');
    expect(wordBox().value).toBe('');
    expect(said()).toBe('"contact" is hidden now.');
    expect(document.activeElement).toBe(wordBox());
  });

  it('says plainly that a word the text does not hold is hidden all the same', async () => {
    const onHideWord = vi.fn(() => null);
    const { view } = setup({ onHideWord });
    await userEvent.type(wordBox(), ZENT);
    await userEvent.click(hideIt());
    expect(said())
      .toBe(`"${ZENT}" is hidden now. It was not found in this text, but it will be hidden wherever it appears.`);
    // A word the text does hold is never given that sentence.
    view.unmount();
    setup({ onHideWord });
    await userEvent.type(wordBox(), 'contact');
    await userEvent.click(hideIt());
    expect(said()).toBe('"contact" is hidden now.');
  });

  it('asks the text as typed, so a word that already stands inside a token is not called missing', async () => {
    const holdsWord = vi.fn(() => true);
    setup({ onHideWord: vi.fn(() => null), holdsWord });
    await userEvent.type(wordBox(), ZENT);
    await userEvent.click(hideIt());
    expect(holdsWord).toHaveBeenCalledWith(ZENT);
    expect(said()).toBe(`"${ZENT}" is hidden now.`);
  });

  it('is stale only until the new preview arrives, so no button is left blocked', async () => {
    const onHideWord = vi.fn(() => null);
    const { props, view } = setup({ onHideWord });
    await userEvent.type(wordBox(), 'contact');
    await userEvent.click(hideIt());
    expect(confirmBtn()).toBeDisabled();
    // The parent made the preview again: a new object, the same words, because the word it hid was not in this text.
    view.rerender(<MaskPreview {...props} preview={{ ...preview }} />);
    expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeEnabled();
  });

  it('lists the words hidden so far and shows one again', async () => {
    const onShowWord = vi.fn();
    setup({ hiddenWords: [{ id: 'hw1', name: ZENT }], onShowWord });
    expect(screen.getByRole('heading', { name: 'Words you hid' })).toBeInTheDocument();
    expect(screen.getByText(ZENT)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: `Show again: ${ZENT}` }));
    expect(onShowWord).toHaveBeenCalledWith('hw1');
    expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeDisabled();
  });

  it('offers the places and offices found in the text beside the names', async () => {
    const onHideWord = vi.fn(() => null);
    setup({ suggestedPlaces: [ZENT], suggestedNotInRegister: ['Mirel Tandakar'], onHideWord });
    expect(screen.getByRole('heading', { name: 'Places and offices found in the text' })).toBeInTheDocument();
    expect(screen.getByText('The model will see these as typed. Hide the ones that could point to your client.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: `Hide ${ZENT}` }));
    expect(onHideWord).toHaveBeenCalledWith(ZENT);
    // A name keeps its own button and is never mixed up with a place.
    expect(screen.getByRole('button', { name: 'Add Mirel Tandakar to register' })).toBeInTheDocument();
  });

  it('keeps Confirm and send as the one next step, with no Refresh preview button', () => {
    setup();
    expect(confirmBtn().className).toContain('btn-primary');
    expect(screen.queryByRole('button', { name: 'Refresh preview' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel' }).className).toContain('btn-quiet');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
