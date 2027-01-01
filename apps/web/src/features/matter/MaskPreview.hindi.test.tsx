// The mask preview and its visible-name notice, read in Hindi: no English is left on them in any state, the actions
// call back with exactly the values they pass in English, and a change of the language keeps the preview and what the
// advocate has done on this screen. The masked text, the party names and the words of a name are data: never translated.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { MaskPreview as Preview } from '@arzi/core/masking';
import type { MaskPreviewProps } from '../../contract';
import { renderHindi, englishLeft } from '../../i18n/testing';
import { UiLangProvider } from '../../i18n/language';
import { MaskPreview } from './MaskPreview';
import type { HideNamePartProps, NamedParty, PossibleNamesProps } from './MaskPreview';

const phone = ['98', '765', '43210'].join('');
const head = 'Order against ';
const tok1 = '[[PARTY_1]]';
const mid = ' and ';
const tok2 = '[[PARTY_2]]';
const masked = `${head}${tok1}${mid}${tok2}; contact ${phone}.`;
const s1 = head.length;
const s2 = s1 + tok1.length + mid.length;
const preview: Preview = {
  masked,
  spans: [{ start: s1, end: s1 + tok1.length, token: tok1 }, { start: s2, end: s2 + tok2.length, token: tok2 }],
  unmaskedHits: [],
  warnings: [],
};

const MIREL: NamedParty = { id: 'pb', name: 'Mirel Tandakar', aliases: [] };
const ROVAN: NamedParty = { id: 'pe', name: 'Rovan Tandakar', aliases: [] };
const TAND = { partyId: 'pb', word: 'Tandakar' };
const QUIL = 'Zorvan Quillfeather';
const ZENT = 'Zentapur school';

// What the test itself put on the screen: the draft text and the names. Everything else must be Hindi.
const DATA = [head, tok1, mid, tok2, '; contact ', phone, 'Mirel Tandakar', 'Rovan Tandakar', 'Tandakar', QUIL, ZENT];

function propsOf(over: Partial<MaskPreviewProps & HideNamePartProps & PossibleNamesProps> = {}):
  MaskPreviewProps & HideNamePartProps & PossibleNamesProps {
  return {
    preview,
    suggestedNotInRegister: [],
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
    onAddName: vi.fn(),
    onRefresh: vi.fn(),
    visibleParts: [],
    parties: [],
    onHidePart: vi.fn(),
    ...over,
  };
}

function InLang({ lang, children }: { lang: UiLang; children: ReactNode }) {
  return <UiLangProvider value={lang}>{children}</UiLangProvider>;
}

const setup = (over: Partial<MaskPreviewProps & HideNamePartProps> = {}) => {
  const props = propsOf(over);
  const view = renderHindi(<MaskPreview {...props} />);
  return { props, view };
};

describe('MaskPreview in Hindi', () => {
  it('names its region and its buttons in Hindi and holds the masked text unchanged', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'छिपाया गया पाठ' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'छिपाया गया पाठ' }).textContent).toBe(masked);
    expect(screen.getByRole('button', { name: 'पुष्टि करें और भेजें' })).toBeEnabled();
    // No Refresh preview button: the preview is made again by itself when it is out of date.
    expect(screen.queryByRole('button', { name: 'पूर्वावलोकन ताज़ा करें' })).toBeNull();
    expect(screen.getByRole('button', { name: 'रद्द करें' })).toBeInTheDocument();
  });

  it('leaves no English on the screen in any state', () => {
    const states: Partial<MaskPreviewProps & HideNamePartProps>[] = [
      {},
      { preview: { ...preview, unmaskedHits: [QUIL] } },
      { preview: { ...preview, warnings: ['phone', 'aadhaar_like'] } },
      { suggestedNotInRegister: [QUIL] },
      { visibleParts: [TAND], parties: [MIREL] },
      { visibleParts: [TAND, { partyId: 'pe', word: 'Tandakar' }], parties: [MIREL, ROVAN] },
      { preview: { ...preview, warnings: ['phone'], unmaskedHits: [QUIL] }, suggestedNotInRegister: [QUIL],
        visibleParts: [TAND], parties: [MIREL] },
      { suggestedPlaces: [ZENT] },
      { hiddenWords: [{ id: 'hw1', name: ZENT }] },
    ];
    for (const over of states) {
      const { view } = setup(over);
      expect(englishLeft(view.container, DATA)).toEqual([]);
      view.unmount();
    }
  });

  it('says which names are not masked, and keeps the sending blocked', async () => {
    const { props } = setup({ preview: { ...preview, unmaskedHits: [QUIL] } });
    expect(screen.getByRole('alert').textContent).toContain('नाम छिपे नहीं हैं');
    expect(within(screen.getByRole('alert')).getByText(QUIL)).toBeInTheDocument();
    const confirm = screen.getByRole('button', { name: 'पुष्टि करें और भेजें' });
    expect(confirm).toBeDisabled();
    await userEvent.click(confirm);
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it('names the kind of number in a warning, never the digits', () => {
    setup({ preview: { ...preview, warnings: ['phone', 'aadhaar_like'] } });
    const items = within(screen.getByRole('list', { name: 'चेतावनी' })).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]?.textContent).toContain('फ़ोन नंबर');
    expect(items[1]?.textContent).toContain('आधार जैसा नंबर');
    for (const item of items) {
      expect(item.textContent).not.toMatch(/\d{4}/);
      expect(item.textContent).not.toMatch(/[A-Za-z]{2,}/);
    }
  });

  it('offers each name found in the text in Hindi and adds it with the same value as in English', async () => {
    const hindi = setup({ suggestedNotInRegister: [QUIL] });
    // Decision 6.10: the heading says these are possible names to check, in Hindi too.
    expect(screen.getByRole('heading', { level: 3, name: 'संभावित नाम, कृपया जाँचें' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: `${QUIL} को रजिस्टर में जोड़ें` }));
    expect(hindi.props.onAddName).toHaveBeenCalledWith(QUIL);
    expect(screen.getByRole('button', { name: 'पुष्टि करें और भेजें' })).toBeDisabled();
    expect(screen.getByRole('status').textContent).toContain('रजिस्टर बदल गया');
  });

  it('says a still visible part of a name in Hindi and hides it through the register', async () => {
    const props = propsOf({ visibleParts: [TAND], parties: [MIREL] });
    const view = render(
      <InLang lang="hi">
        <MaskPreview {...props} />
      </InLang>,
    );
    expect(screen.getByRole('status').textContent).toContain('Tandakar');
    expect(screen.getByRole('status').textContent).toContain('किसी पक्ष के नाम का एक हिस्सा अभी दिख रहा है');
    await userEvent.click(screen.getByRole('button', { name: 'Tandakar छिपाएँ' }));
    expect(props.onHidePart).toHaveBeenCalledWith('pb', 'Tandakar');
    view.rerender(
      <InLang lang="hi">
        <MaskPreview {...props} visibleParts={[]} />
      </InLang>,
    );
    expect(screen.getByText(/Tandakar अब छिपा दिया गया है/)).toBeInTheDocument();
    expect(englishLeft(view.container, DATA)).toEqual([]);
    view.rerender(
      <InLang lang="hi">
        <MaskPreview {...props} visibleParts={[]} preview={{ ...preview, masked: `${masked} ` }} />
      </InLang>,
    );
    expect(screen.getByText('नाम का एक दिखता हिस्सा छिपा दिया गया।')).toBeInTheDocument();
  });

  it('asks which party a shared word belongs to, in Hindi, and adds it to the party chosen', async () => {
    const { props } = setup({
      visibleParts: [TAND, { partyId: 'pe', word: 'Tandakar' }],
      parties: [MIREL, ROVAN],
    });
    await userEvent.click(screen.getByRole('button', { name: 'किसी एक पक्ष के लिए Tandakar छिपाएँ' }));
    expect(props.onHidePart).not.toHaveBeenCalled();
    const choice = screen.getByRole('group', { name: 'Tandakar किस पक्ष का है' });
    expect(choice.textContent).toContain('एक से अधिक पक्षों में Tandakar शब्द है: Mirel Tandakar, Rovan Tandakar।');
    await userEvent.click(within(choice).getByRole('button', { name: 'Rovan Tandakar में जोड़ें' }));
    expect(props.onHidePart).toHaveBeenCalledWith('pe', 'Tandakar');
  });

  it('names a party it does not know in Hindi, never in English', async () => {
    const { view } = setup({
      visibleParts: [{ partyId: 'pz', word: 'Tandakar' }, { partyId: 'py', word: 'Tandakar' }],
      parties: [],
    });
    await userEvent.click(screen.getByRole('button', { name: 'किसी एक पक्ष के लिए Tandakar छिपाएँ' }));
    const choice = screen.getByRole('group', { name: 'Tandakar किस पक्ष का है' });
    expect(within(choice).getAllByRole('button', { name: 'उस पक्ष में जोड़ें' })).toHaveLength(2);
    expect(englishLeft(view.container, DATA)).toEqual([]);
  });

  it('calls back with exactly the values the English screen calls back with', async () => {
    const englishProps = propsOf({ suggestedNotInRegister: [QUIL] });
    const en = render(<MaskPreview {...englishProps} />);
    await userEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add Zorvan Quillfeather to register' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    en.unmount();

    const hindi = setup({ suggestedNotInRegister: [QUIL] });
    await userEvent.click(screen.getByRole('button', { name: 'पुष्टि करें और भेजें' }));
    await userEvent.click(screen.getByRole('button', { name: 'Zorvan Quillfeather को रजिस्टर में जोड़ें' }));
    await userEvent.click(screen.getByRole('button', { name: 'रद्द करें' }));

    expect(vi.mocked(hindi.props.onConfirm).mock.calls).toEqual(vi.mocked(englishProps.onConfirm).mock.calls);
    for (const fn of [englishProps.onRefresh, hindi.props.onRefresh, englishProps.onCancel, hindi.props.onCancel]) {
      expect(vi.mocked(fn)).toHaveBeenCalledTimes(1);
    }
    // Refreshing is the app's own automatic try, with no click event handed on.
    expect(vi.mocked(englishProps.onRefresh).mock.calls).toEqual([[]]);
    expect(vi.mocked(hindi.props.onRefresh).mock.calls).toEqual([[]]);
    expect(hindi.props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('keeps the preview and what was done on it when the language changes', async () => {
    const props = propsOf({ visibleParts: [TAND], parties: [MIREL] });
    const view = render(
      <InLang lang="hi">
        <MaskPreview {...props} />
      </InLang>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tandakar छिपाएँ' }));
    view.rerender(
      <InLang lang="en">
        <MaskPreview {...props} visibleParts={[]} />
      </InLang>,
    );
    expect(screen.getByRole('heading', { name: 'Masked text' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent).toBe(masked);
    expect(screen.getByText(/Tandakar is now hidden/)).toBeInTheDocument();
    view.rerender(
      <InLang lang="hi">
        <MaskPreview {...props} visibleParts={[]} />
      </InLang>,
    );
    expect(screen.getByRole('heading', { name: 'छिपाया गया पाठ' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'छिपाया गया पाठ' }).textContent).toBe(masked);
    expect(screen.getByText(/Tandakar अब छिपा दिया गया है/)).toBeInTheDocument();
  });

  it('keeps a chosen party, the draft text and a blocked preview across a language change', async () => {
    const props = propsOf({
      visibleParts: [TAND, { partyId: 'pe', word: 'Tandakar' }],
      parties: [MIREL, ROVAN],
      suggestedNotInRegister: [QUIL],
    });
    const view = render(
      <InLang lang="hi">
        <MaskPreview {...props} />
      </InLang>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'किसी एक पक्ष के लिए Tandakar छिपाएँ' }));
    view.rerender(
      <InLang lang="en">
        <MaskPreview {...props} />
      </InLang>,
    );
    const choice = screen.getByRole('group', { name: 'Which party has Tandakar' });
    await userEvent.click(within(choice).getByRole('button', { name: 'Add to Rovan Tandakar' }));
    expect(props.onHidePart).toHaveBeenCalledWith('pe', 'Tandakar');
    expect(screen.getByText(/Tandakar is now hidden/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Masked text' }).textContent).toBe(masked);

    view.rerender(
      <InLang lang="hi">
        <MaskPreview {...props} />
      </InLang>,
    );
    await userEvent.click(screen.getByRole('button', { name: `${QUIL} को रजिस्टर में जोड़ें` }));
    view.rerender(
      <InLang lang="en">
        <MaskPreview {...props} />
      </InLang>,
    );
    expect(screen.getByText(/The register changed after this preview was made/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm and send' })).toBeDisabled();
  });

  it('says in Hindi that a name from the question is not hidden when it still stands in another word', async () => {
    const props = propsOf({
      preview: { ...preview, masked: 'Renu2 went home', spans: [] }, possibleNames: ['Renu'], possibleNamesWait: true,
      onHideWord: vi.fn(() => null),
    });
    const view = renderHindi(<MaskPreview {...props} />);
    await userEvent.click(screen.getByRole('button', { name: 'Renu छिपाएँ' }));
    const hideSection = screen.getByRole('heading', { name: 'एक और शब्द छिपाएँ' }).closest('section') as HTMLElement;
    expect(within(hideSection).getByRole('status').textContent)
      .toBe('"Renu" अब छिपा दिया गया है। यह इस पाठ में नहीं मिला, पर जहाँ भी आएगा वहाँ छिपा रहेगा।');
    expect(englishLeft(view.container, ['Renu2 went home', 'Renu', ...DATA])).toEqual([]);
  });

  it('hides a word in Hindi: the box, a problem, and the word that is hidden now', async () => {
    const first = setup({ onHideWord: () => 'looks_like_code' });
    expect(screen.getByRole('heading', { name: 'एक और शब्द छिपाएँ' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('छिपाने के लिए शब्द या नाम'), ZENT);
    await userEvent.click(screen.getByRole('button', { name: 'यह शब्द छिपाएँ' }));
    expect(screen.getByRole('alert').textContent)
      .toBe('यह किसी अंक या कोड जैसा दिखता है और इसे छिपाने से पाठ के आँकड़े बदल जाएँगे।');
    expect(englishLeft(first.view.container, DATA)).toEqual([]);
    first.view.unmount();

    const second = setup({ onHideWord: () => null, hiddenWords: [{ id: 'hw1', name: ZENT }] });
    expect(screen.getByRole('heading', { name: 'आपने जो शब्द छिपाए' })).toBeInTheDocument();
    expect(screen.getByText('फिर दिखाएँ')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('छिपाने के लिए शब्द या नाम'), ZENT);
    await userEvent.click(screen.getByRole('button', { name: 'यह शब्द छिपाएँ' }));
    const hideSection = screen.getByRole('heading', { name: 'एक और शब्द छिपाएँ' }).closest('section') as HTMLElement;
    expect(within(hideSection).getByRole('status').textContent)
      .toBe(`"${ZENT}" अब छिपा दिया गया है। यह इस पाठ में नहीं मिला, पर जहाँ भी आएगा वहाँ छिपा रहेगा।`);
    expect(screen.getByRole('button', { name: `फिर दिखाएँ: ${ZENT}` })).toBeInTheDocument();
    expect(englishLeft(second.view.container, DATA)).toEqual([]);
  });
});
