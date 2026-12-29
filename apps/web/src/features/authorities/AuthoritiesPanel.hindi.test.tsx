// The authorities panel read in Hindi. Every name, court, title and message here is made up for the test, and the
// English that stays on the screen is only the data the test put there. A button is found by its Hindi name.
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import type { AuthoritiesPanelProps, CallResult } from '../../contract';
import type { IkSearchResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import type { UiLang } from '@arzi/core/signaturesNext';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';

const modPath = './AuthoritiesPanel';
const { AuthoritiesPanel } = (await import(/* @vite-ignore */ modPath)) as { AuthoritiesPanel: ComponentType<AuthoritiesPanelProps> };

const attribution = { text: 'Results from a test source', url: 'https://example.com/terms' };
const hit = { docId: '1234', title: 'Quillfeather v. State', court: 'Test High Court', date: '2020-01-01', citation: null, snippet: 'about transfer' };
const okSearch = (allowModelTransfer = true, allowSessionCache = true): CallResult<IkSearchResponse> => ({ ok: true, data: { attribution, costMicroUsd: 0,
  permissions: { allowModelTransfer, allowSessionCache }, hits: [hit] } });
const emptySearch = (): CallResult<IkSearchResponse> => ({ ok: true, data: { attribution, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [] } });
const entry = (id: string, identity: AuthorityEntry['identity']): AuthorityEntry => ({ source: 'search', addedAt: '2026-01-01T00:00:00.000Z',
  identity, passages: [], authority: { id, ikDocId: '99', title: `Tandakar case ${id}`, citation: 'Test citation', court: 'Test court', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' } });

// What the test itself puts on the screen: names, court, title, snippet, citation and the message the callback returns.
const data = [attribution.text, hit.title, hit.court, hit.snippet, 'Tandakar case a', 'Tandakar case b', 'Tandakar case c',
  'Tandakar case d', 'Tandakar case e', 'Tandakar case f', 'Test citation', 'Test court', 'Not an Indian Kanoon link'];

function setup(over: Partial<AuthoritiesPanelProps> = {}) {
  const props: AuthoritiesPanelProps = { entries: [], attribution: null, onSearch: vi.fn(async () => okSearch()), onAddHit: vi.fn(async () => {}),
    onAddLink: vi.fn(async () => ({ ok: true, message: '' })), onRemove: vi.fn(), onOpen: vi.fn(), ...over };
  const view = renderHindi(<AuthoritiesPanel {...props} />);
  return { ...props, view };
}
const nothingInEnglish = (view: { container: HTMLElement }, extra: readonly string[] = []): void => {
  expect(englishLeft(view.container, [...data, ...extra])).toEqual([]);
};

async function search(text = 'transfer') {
  fireEvent.change(screen.getByRole('searchbox', { name: 'इंडियन कानून में खोजें' }), { target: { value: text } });
  await userEvent.click(screen.getByRole('button', { name: 'खोजें' }));
}
const authItem = (i: number) => within(within(screen.getByRole('list', { name: 'प्राधिकार' })).getAllByRole('listitem')[i]!);

// A screen whose language can be changed while it is open.
let switchTo: (lang: UiLang) => void = () => {};
const Harness = ({ children }: { children: ReactNode }) => {
  const [lang, setLang] = useState<UiLang>('en');
  switchTo = setLang;
  return <UiLangProvider value={lang}>{children}</UiLangProvider>;
};

describe('AuthoritiesPanel in Hindi', () => {
  it('the empty panel reads in Hindi, with its attribution', () => {
    const { view } = setup({ attribution });
    expect(screen.getByRole('heading', { name: 'इंडियन कानून में खोजें' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'इंडियन कानून में खोजें' })).toBeInTheDocument();
    const box = screen.getByRole('searchbox', { name: 'इंडियन कानून में खोजें' });
    const hint = document.getElementById(box.getAttribute('aria-describedby') ?? '');
    expect(hint).not.toBeNull();
    expect(hint).toHaveTextContent('मुकदमे का नाम, धारा या शब्द');
    expect(screen.getByRole('button', { name: 'खोजें' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'लिंक से जोड़ें' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'इंडियन कानून लिंक' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'लिंक जोड़ें' })).toBeInTheDocument();
    expect(screen.getByText('अभी कोई प्राधिकार नहीं है।')).toBeInTheDocument();
    nothingInEnglish(view);
  });

  it('a search and its results read in Hindi', async () => {
    const { view } = setup({ onSearch: vi.fn(async () => okSearch(false, false)) });
    await search();
    expect(screen.getByRole('heading', { name: 'खोज के परिणाम' })).toBeInTheDocument();
    expect(screen.getByText('पाठ मॉडल को नहीं भेजा जा सकता')).toBeInTheDocument();
    expect(screen.getByText('इस सत्र के बाद परिणाम नहीं रखे जाते')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'जोड़ें' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'अगला पेज' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: attribution.text })).toHaveAttribute('href', attribution.url);
    nothingInEnglish(view);
  });

  it('a page with no results says so in Hindi', async () => {
    const { view } = setup({ onSearch: vi.fn(async () => emptySearch()) });
    await search();
    expect(screen.getByText('कोई निर्णय नहीं मिला। कम या दूसरे शब्द आज़माएँ।')).toBeInTheDocument();
    nothingInEnglish(view);
  });

  it('says a judgment already on the list in Hindi', async () => {
    const { view } = setup({ onAddLink: vi.fn(async () => ({ ok: true, message: '', alreadyListed: true })) });
    fireEvent.change(screen.getByRole('textbox', { name: 'इंडियन कानून लिंक' }), { target: { value: 'https://indiankanoon.org/doc/1234/' } });
    await userEvent.click(screen.getByRole('button', { name: 'लिंक जोड़ें' }));
    expect(await screen.findByText('यह निर्णय पहले से सूची में है।', { selector: '[role="status"]' })).toBeInTheDocument();
    nothingInEnglish(view);
  });

  it('every identity badge reads in Hindi, with Retry only on a failed lookup', () => {
    const { view } = setup({ entries: [entry('a', 'pending'), entry('b', 'found'), entry('c', 'details_differ'), entry('d', 'not_found'),
      entry('e', 'lookup_failed'), entry('f', 'not_checked')], attribution });
    ['जाँच हो रही है', 'मिल गया', 'विवरण मेल नहीं खाते', 'नहीं मिला', 'जाँच विफल रही', 'अभी जाँचा नहीं गया']
      .forEach((badge, i) => expect(authItem(i).getByText(badge)).toBeInTheDocument());
    expect(authItem(4).getByRole('button', { name: 'दोबारा कोशिश करें' })).toBeInTheDocument();
    expect(authItem(3).queryByRole('button', { name: 'दोबारा कोशिश करें' })).not.toBeInTheDocument();
    expect(authItem(0).getByRole('button', { name: 'खोलें' })).toBeInTheDocument();
    expect(authItem(0).getByRole('button', { name: 'हटाएँ' })).toBeInTheDocument();
    nothingInEnglish(view);
  });

  it('the search calls back with the same values as in English', async () => {
    const p = setup();
    await search('transfer');
    expect(p.onSearch).toHaveBeenCalledWith('transfer', 0, undefined, expect.any(Function));
    await userEvent.click(await screen.findByRole('button', { name: 'अगला पेज' }));
    expect(p.onSearch).toHaveBeenLastCalledWith('transfer', 1, undefined, expect.any(Function));
    await userEvent.click(within(screen.getByRole('list', { name: 'खोज के परिणाम' })).getByRole('button', { name: 'जोड़ें' }));
    expect(p.onAddHit).toHaveBeenCalledWith(hit);
  });

  it('adds a link in Hindi and passes the typed address through unchanged', async () => {
    const p = setup();
    fireEvent.change(screen.getByRole('textbox', { name: 'इंडियन कानून लिंक' }), { target: { value: 'https://example.com/x' } });
    await userEvent.click(screen.getByRole('button', { name: 'लिंक जोड़ें' }));
    expect(p.onAddLink).toHaveBeenCalledWith('https://example.com/x');
    expect(await screen.findByText('प्राधिकार जोड़ दिया गया।', { selector: '[role="status"]' })).toBeInTheDocument();
  });

  it('opens and removes an authority by id in Hindi', async () => {
    const p = setup({ entries: [entry('a', 'found')] });
    await userEvent.click(authItem(0).getByRole('button', { name: 'खोलें' }));
    expect(p.onOpen).toHaveBeenCalledWith('a');
    await userEvent.click(authItem(0).getByRole('button', { name: 'हटाएँ' }));
    expect(p.onRemove).toHaveBeenCalledWith('a');
    expect(p.onRemove).toHaveBeenCalledTimes(1);
  });

  it('an unmasked name in the query shows the Hindi instruction', async () => {
    const { view } = setup({ onSearch: vi.fn(async (): Promise<CallResult<IkSearchResponse>> =>
      ({ ok: false, status: 0, code: 'unmasked_name', message: 'refused', retryable: false })) });
    await search('Zorvan Quillfeather transfer');
    expect(await screen.findByRole('alert')).toHaveTextContent('खोज से पक्षकारों के नाम हटाएँ');
    nothingInEnglish(view, ['Zorvan Quillfeather transfer']);
  });

  it('a failed search and a failed link read in Hindi', async () => {
    const p = setup({ onSearch: vi.fn(async () => { throw new Error('offline'); }),
      onAddLink: vi.fn(async () => ({ ok: false, message: 'Not an Indian Kanoon link' })) });
    await search();
    expect(await screen.findByText('खोज नहीं चल सकी। दोबारा कोशिश करें।')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'लिंक जोड़ें' }));
    expect(await screen.findByText('पहले इंडियन कानून लिंक चिपकाएँ।')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: 'इंडियन कानून लिंक' }), { target: { value: 'https://example.com/x' } });
    await userEvent.click(screen.getByRole('button', { name: 'लिंक जोड़ें' }));
    expect(await screen.findByText('Not an Indian Kanoon link')).toBeInTheDocument();
    expect(p.onAddLink).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('The link could not be read. Try again.')).not.toBeInTheDocument();
  });

  it('keeps the typed words when the language changes while the panel is open', async () => {
    render(<AuthoritiesPanel entries={[]} attribution={null} onSearch={async () => okSearch()} onAddHit={async () => {}}
      onAddLink={async () => ({ ok: true, message: '' })} onRemove={() => {}} onOpen={() => {}} />, { wrapper: Harness });
    const query = screen.getByRole('searchbox', { name: 'Search Indian Kanoon' });
    const link = screen.getByRole('textbox', { name: 'Indian Kanoon link' });
    fireEvent.change(query, { target: { value: 'transfer order' } });
    fireEvent.change(link, { target: { value: 'https://example.com/y' } });
    act(() => switchTo('hi'));
    expect(screen.getByRole('searchbox', { name: 'इंडियन कानून में खोजें' })).toHaveValue('transfer order');
    expect(screen.getByRole('textbox', { name: 'इंडियन कानून लिंक' })).toHaveValue('https://example.com/y');
    expect(screen.getByRole('button', { name: 'खोजें' })).toBeInTheDocument();
  });
});
