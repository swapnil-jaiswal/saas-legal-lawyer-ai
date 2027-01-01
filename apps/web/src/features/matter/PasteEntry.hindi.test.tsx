// The paste screen read in Hindi: every word on it is Hindi, the text the advocate pasted and the names found
// in it are left exactly as they came, the buttons do the same work as in English, and a change of the
// interface language with the screen open keeps what was typed.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { translate } from '@arzi/core/i18n';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { PasteEntryProps } from '../../contract';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';

const modPath = './PasteEntry';
type Props = PasteEntryProps & { onAddParty?(): void; orderFile?: ReactNode };
const { PasteEntry } = (await import(/* @vite-ignore */ modPath)) as { PasteEntry: ComponentType<Props> };

const hi = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('hi', key, params);
const en = (key: string, params?: Readonly<Record<string, string | number>>): string => translate('en', key, params);

const ORDER = 'Order passed against Zorvan Quillfeather.';
const FACTS = 'Mirel Tandakar served notice.';
const NAME = 'Mirel Tandakar';
const DATA = [ORDER, FACTS, NAME];

const propsOf = (over: Partial<Props> = {}): Props => ({
  orderText: ORDER, bareFacts: FACTS, suggestedNames: [], registerHasParty: true, changedSinceSnapshot: false,
  stalePreview: false, onChange: vi.fn(), onAddName: vi.fn(), onSubmit: vi.fn(), onRefreshPreview: vi.fn(),
  busy: false, ...over,
});

const inLang = (lang: UiLang, over: Partial<Props> = {}) => {
  const props = propsOf(over);
  const view = render(<PasteEntry {...props} />, {
    wrapper: ({ children }: { children: ReactNode }) => <UiLangProvider value={lang}>{children}</UiLangProvider>,
  });
  return { props, unmount: view.unmount };
};

describe('PasteEntry in Hindi', () => {
  it('shows the empty screen in Hindi with the two boxes named in Hindi', () => {
    renderHindi(<PasteEntry {...propsOf({ orderText: '', bareFacts: '' })} />);
    expect(screen.getByRole('heading', { name: hi('stagesix_entry.heading') })).toBeInTheDocument();
    expect(screen.getByText(hi('facts.paste_intro'))).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: hi('facts.impugned_order') })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: hi('facts.bare_facts') })).toHaveValue('');
    expect(screen.getByRole('button', { name: hi('polish_entry.check_sent') })).toBeEnabled();
    expect(screen.queryByRole('button', { name: hi('facts.refresh_preview') })).not.toBeInTheDocument();
    expect(englishLeft(document.body)).toEqual([]);
  });

  it('shows a filled screen in Hindi with the pasted text and the suggested names untouched', () => {
    renderHindi(<PasteEntry {...propsOf({ suggestedNames: [NAME] })} />);
    expect(screen.getByRole('textbox', { name: hi('facts.impugned_order') })).toHaveValue(ORDER);
    expect(screen.getByRole('textbox', { name: hi('facts.bare_facts') })).toHaveValue(FACTS);
    expect(screen.getByRole('group', { name: hi('facts.names_found') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: hi('facts.add_name_to_register', { name: NAME }) })).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('says in Hindi that the register has no party yet, offers Add a party and keeps the review open', async () => {
    const onAddParty = vi.fn();
    const { props: p } = inLang('hi', { registerHasParty: false, onAddParty });
    const review = screen.getByRole('button', { name: hi('polish_entry.check_sent') });
    expect(review).toBeEnabled();
    expect(screen.getByText(hi('facts.need_party'))).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: hi('design_m.add_party') }));
    expect(onAddParty).toHaveBeenCalledTimes(1);
    await userEvent.click(review);
    expect(p.onSubmit).toHaveBeenCalledTimes(1);
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('says in Hindi that the preview is out of date, and keeps the review blocked', async () => {
    const { props: p } = inLang('hi', { stalePreview: true, changedSinceSnapshot: true });
    const review = screen.getByRole('button', { name: hi('polish_entry.check_sent') });
    expect(review).toBeDisabled();
    expect(screen.getByText(hi('facts.stale_preview'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: hi('facts.refresh_preview') })).not.toBeInTheDocument();
    await userEvent.click(review);
    expect(p.onSubmit).not.toHaveBeenCalled();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('keeps the review blocked while busy, in Hindi', () => {
    inLang('hi', { busy: true });
    expect(screen.getByRole('button', { name: hi('polish_entry.check_sent') })).toBeDisabled();
    expect(screen.queryByRole('button', { name: hi('facts.refresh_preview') })).not.toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('reports the text changed after the preview in Hindi, and nothing about it when it is current', () => {
    const first = renderHindi(<PasteEntry {...propsOf({ changedSinceSnapshot: true })} />);
    expect(screen.getByText(hi('facts.changed_since_preview'))).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
    first.unmount();
    inLang('hi');
    expect(screen.queryByText(hi('facts.changed_since_preview'))).not.toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('reviews and adds a name in Hindi with the same values as in English', async () => {
    const act = async (lang: UiLang) => {
      const calls: unknown[] = [];
      const { unmount } = inLang(lang, {
        suggestedNames: [NAME],
        onSubmit: () => calls.push(['submit']),
        onAddName: (name: string) => calls.push(['add', name]),
        onChange: (v) => calls.push(['change', v]),
      });
      await userEvent.click(screen.getByRole('button', { name: translate(lang, 'polish_entry.check_sent') }));
      await userEvent.click(screen.getByRole('button', { name: translate(lang, 'facts.add_name_to_register', { name: NAME }) }));
      await userEvent.click(screen.getByRole('button', { name: translate(lang, 'parties.role.petitioner') }));
      fireEvent.change(screen.getByRole('textbox', { name: translate(lang, 'facts.impugned_order') }),
        { target: { value: 'Edited order' } });
      expect(calls.filter((c) => (c as unknown[])[0] === 'submit')).toHaveLength(1);
      unmount();
      return calls;
    };
    const hindi = await act('hi');
    const english = await act('en');
    expect(hindi).toEqual(english);
    expect(hindi).toEqual([['submit'], ['add', NAME], ['change', { orderText: 'Edited order' }]]);
  });

  it('keeps what was typed when the interface language changes under it', async () => {
    const Harness = () => {
      const [lang, setLang] = useState<UiLang>('hi');
      const [orderText, setOrderText] = useState(ORDER);
      const [bareFacts, setBareFacts] = useState(FACTS);
      return (
        <div>
          <button type="button" onClick={() => setLang((now) => (now === 'hi' ? 'en' : 'hi'))}>switch</button>
          <div data-testid="screen">
            <UiLangProvider value={lang}>
              <PasteEntry {...propsOf({ orderText, bareFacts })}
                onChange={(p) => {
                  if (p.orderText !== undefined) setOrderText(p.orderText);
                  if (p.bareFacts !== undefined) setBareFacts(p.bareFacts);
                }} />
            </UiLangProvider>
          </div>
        </div>
      );
    };
    render(<Harness />);
    fireEvent.change(screen.getByRole('textbox', { name: hi('facts.impugned_order') }), { target: { value: 'नया आदेश' } });
    // Every word is Hindi while the language is Hindi, the pasted text aside.
    expect(englishLeft(screen.getByTestId('screen'), ['नया आदेश', FACTS])).toEqual([]);
    // In English the same boxes are named in English, and the typed text is still there.
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(screen.getByRole('textbox', { name: en('facts.impugned_order') })).toHaveValue('नया आदेश');
    expect(screen.getByRole('textbox', { name: en('facts.bare_facts') })).toHaveValue(FACTS);
    expect(screen.getByRole('button', { name: en('polish_entry.check_sent') })).toBeInTheDocument();
    // Back in Hindi, the typed text survived both changes.
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(screen.getByRole('textbox', { name: hi('facts.impugned_order') })).toHaveValue('नया आदेश');
  });

  // Final polish: the heading, "Upload the order" inside the order box and the note above the send button in Hindi.
  it('shows Upload the order and the nothing-sent note in Hindi and opens the order file on it', async () => {
    // A phone screen (max-width: 639.98px): "Upload the order" asks for the file chooser itself and the panel stays.
    const own = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    const media = (query: string): MediaQueryList => ({
      matches: query === '(max-width: 639.98px)', media: query, onchange: null,
      addListener: () => undefined, removeListener: () => undefined,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList;
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: media });
    try {
      const { container } = renderHindi(<PasteEntry {...propsOf({})} orderFile={<p>फ़ाइल स्थान</p>} />);
      expect(screen.getByRole('heading', { name: hi('stagesix_entry.heading') })).toBeInTheDocument();
      expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
      const upload = screen.getByRole('button', { name: hi('polish_entry.upload_order') });
      expect(screen.getByText(hi('polish_entry.nothing_sent'))).toBeInTheDocument();
      expect(screen.queryByText('फ़ाइल स्थान')).not.toBeInTheDocument();
      await userEvent.click(upload);
      expect(screen.getByText('फ़ाइल स्थान')).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: hi('facts.impugned_order') })).toHaveValue(ORDER);
      // Phone rules (item 11): another press asks for the file chooser again, so the panel stays in place.
      await userEvent.click(upload);
      expect(screen.getByText('फ़ाइल स्थान')).toBeInTheDocument();
      expect(englishLeft(container, DATA)).toEqual([]);
    } finally {
      if (own === undefined) Reflect.deleteProperty(window, 'matchMedia');
      else Object.defineProperty(window, 'matchMedia', own);
    }
  });
});
