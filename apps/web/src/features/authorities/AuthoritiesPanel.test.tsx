// Expects export AuthoritiesPanel: React component taking AuthoritiesPanelProps (apps/web/src/contract.ts) from './AuthoritiesPanel'.
// Labels: a search box "Search Indian Kanoon" with a button "Search" (page 0) and, after results, "Next page"; a list
// "Search results" with an "Add" button per hit; the attribution text of the response (a link to its url) wherever
// results appear, and the attribution prop beside the list; with permissions.allowModelTransfer false the text "Text
// may not be sent to the model"; a refused search with code unmasked_name shows an alert "Remove party names from the
// search"; a text box "Indian Kanoon link" with a button "Add link" whose returned message shows as an alert when ok is
// false; a list "Authorities" with one item per entry showing its title, an identity badge ("Checking", "Found",
// "Details differ", "Not found", "Lookup failed" plus a "Retry" button) and buttons "Open" and "Remove".
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { AuthoritiesPanelProps, CallResult } from '../../contract';
import type { IkSearchResponse } from '@arzi/core/api';
import type { AuthorityEntry } from '@arzi/core/citations';
import { translate } from '@arzi/core/i18n';

const modPath = './AuthoritiesPanel';
const { AuthoritiesPanel } = (await import(/* @vite-ignore */ modPath)) as { AuthoritiesPanel: ComponentType<AuthoritiesPanelProps> };

const attribution = { text: 'Results from a test source', url: 'https://example.com/terms' };
const hit = { docId: '1234', title: 'Quillfeather v. State', court: 'Test High Court', date: '2020-01-01', citation: null, snippet: 'about transfer' };
const okSearch = (allowModelTransfer = true): CallResult<IkSearchResponse> => ({ ok: true, data: { attribution, costMicroUsd: 0,
  permissions: { allowModelTransfer, allowSessionCache: true }, hits: [hit] } });
const entry = (id: string, identity: AuthorityEntry['identity']): AuthorityEntry => ({ source: 'search', addedAt: '2026-01-01T00:00:00.000Z',
  identity, passages: [], authority: { id, ikDocId: '99', title: `Tandakar case ${id}`, citation: 'Test citation', court: 'Test court', date: null, fetchedAt: '2026-01-01T00:00:00.000Z' } });

function setup(over: Partial<AuthoritiesPanelProps> = {}) {
  const props: AuthoritiesPanelProps = { entries: [], attribution: null, onSearch: vi.fn(async () => okSearch()), onAddHit: vi.fn(async () => {}),
    onAddLink: vi.fn(async () => ({ ok: true, message: '' })), onRemove: vi.fn(), onOpen: vi.fn(), ...over };
  render(<AuthoritiesPanel {...props} />);
  return props;
}
async function search(text = 'transfer') {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search Indian Kanoon' }), { target: { value: text } });
  await userEvent.click(screen.getByRole('button', { name: 'Search' }));
}
const authItem = (i: number) => within(within(screen.getByRole('list', { name: 'Authorities' })).getAllByRole('listitem')[i]!);

// A stand-in for the phone's rendered box, which jsdom does not compute: a folded extract is three lines tall
// (63 px) whatever its full height, and the short extract named here needs four lines (84 px) when it wraps.
const THREE_LINES_PX = 63;
const FOUR_LINES_PX = 84;
function installFoldLayout(wrapping: { on: boolean }, wrapsText: string): () => void {
  const fullHeight = (el: HTMLElement): number =>
    (el.tagName === 'P' && el.textContent === wrapsText && wrapping.on ? FOUR_LINES_PX : THREE_LINES_PX);
  const savedClient = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
  const savedScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get(this: HTMLElement) {
      const height = fullHeight(this);
      return this.classList.contains('authorities-snippet--clamped') ? Math.min(height, THREE_LINES_PX) : height;
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return fullHeight(this);
    },
  });
  return () => {
    if (savedClient === undefined) delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
    else Object.defineProperty(HTMLElement.prototype, 'clientHeight', savedClient);
    if (savedScroll === undefined) delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollHeight;
    else Object.defineProperty(HTMLElement.prototype, 'scrollHeight', savedScroll);
  };
}

// A stand-in for the browser's font set, so the test can announce a late font load.
function installFonts(): { fire: (type: string) => void; restore: () => void } {
  const saved = Object.getOwnPropertyDescriptor(document, 'fonts');
  const target = new EventTarget();
  Object.defineProperty(document, 'fonts', { configurable: true, value: target });
  return {
    fire: (type) => { target.dispatchEvent(new Event(type)); },
    restore: () => {
      if (saved === undefined) delete (document as unknown as Record<string, unknown>).fonts;
      else Object.defineProperty(document, 'fonts', saved);
    },
  };
}

const shortWrapHit = (snippet: string) => vi.fn(async () => ({ ok: true as const, data: { attribution, costMicroUsd: 0,
  permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [{ ...hit, snippet }] } }));

describe('AuthoritiesPanel', () => {
  it('searches page 0, shows hits with the attribution', async () => {
    const p = setup();
    await search();
    expect(p.onSearch).toHaveBeenCalledWith('transfer', 0, undefined, expect.any(Function));
    expect(await screen.findByRole('list', { name: 'Search results' })).toHaveTextContent('Quillfeather v. State');
    expect(screen.getByRole('link', { name: attribution.text })).toHaveAttribute('href', attribution.url);
  });

  it('shows the permissions with results', async () => {
    setup({ onSearch: vi.fn(async () => okSearch(false)) });
    await search();
    expect(await screen.findByText(/text may not be sent to the model/i)).toBeInTheDocument();
  });

  it('asks for the next page', async () => {
    const p = setup();
    await search();
    await userEvent.click(await screen.findByRole('button', { name: 'Next page' }));
    expect(p.onSearch).toHaveBeenLastCalledWith('transfer', 1, undefined, expect.any(Function));
  });

  it('adds a hit', async () => {
    const p = setup();
    await search();
    const results = within(await screen.findByRole('list', { name: 'Search results' }));
    await userEvent.click(results.getByRole('button', { name: 'Add' }));
    expect(p.onAddHit).toHaveBeenCalledWith(hit);
  });

  it('an unmasked name in the query shows the remove-names message', async () => {
    setup({ onSearch: vi.fn(async (): Promise<CallResult<IkSearchResponse>> =>
      ({ ok: false, status: 0, code: 'unmasked_name', message: 'refused', retryable: false })) });
    await search('Zorvan Quillfeather transfer');
    expect(await screen.findByRole('alert')).toHaveTextContent('Remove party names from the search');
  });

  it('shows the case blocked message instead of the remove-names line when the record is not ready', async () => {
    const blocked = translate('en', 'case_register.send_unread');
    setup({ onSearch: vi.fn(async (): Promise<CallResult<IkSearchResponse>> =>
      ({ ok: false, status: 0, code: 'unmasked_name', message: blocked, retryable: false })) });
    await search('transfer');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(blocked);
    expect(alert).not.toHaveTextContent('Remove party names from the search');
  });

  it('shows the message for an invalid link', async () => {
    const p = setup({ onAddLink: vi.fn(async () => ({ ok: false, message: 'Not an Indian Kanoon link' })) });
    fireEvent.change(screen.getByRole('textbox', { name: 'Indian Kanoon link' }), { target: { value: 'https://example.com/x' } });
    await userEvent.click(screen.getByRole('button', { name: 'Add link' }));
    expect(p.onAddLink).toHaveBeenCalledWith('https://example.com/x');
    expect(await screen.findByRole('alert')).toHaveTextContent('Not an Indian Kanoon link');
  });

  // N5: a refused search is told in the advocate's words, from its code, with Try again only where a press can help.
  it('a busy search is told in the advocate\'s words, and Try again searches the same words again', async () => {
    const onSearch = vi.fn(async (): Promise<CallResult<IkSearchResponse>> =>
      ({ ok: false, status: 503, code: 'upstream_unavailable', message: 'Owner: Indian Kanoon is busy', retryable: true }));
    setup({ onSearch });
    await search('dismissal');
    expect(await screen.findByText('The service is busy at the moment, so it did not take this call.')).toBeInTheDocument();
    expect(screen.queryByText('Owner: Indian Kanoon is busy')).not.toBeInTheDocument();
    expect(screen.getByText('This did not use one of your research searches.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onSearch).toHaveBeenCalledTimes(2);
    expect(onSearch).toHaveBeenLastCalledWith('dismissal', 0, undefined, expect.any(Function));
  });

  it('a refused link lookup with a code is told in the advocate\'s words, never the relay\'s', async () => {
    setup({ onAddLink: vi.fn(async () => ({ ok: false, message: 'Owner: provider timed out', code: 'upstream_timeout' as const })) });
    fireEvent.change(screen.getByRole('textbox', { name: 'Indian Kanoon link' }), { target: { value: 'https://example.com/x' } });
    await userEvent.click(screen.getByRole('button', { name: 'Add link' }));
    expect(await screen.findByText('The service took too long to answer, so this call was stopped.')).toBeInTheDocument();
    expect(screen.queryByText('Owner: provider timed out')).not.toBeInTheDocument();
  });

  it('shows five identity badges, with Retry only on a failed lookup', () => {
    setup({ entries: [entry('a', 'pending'), entry('b', 'found'), entry('c', 'details_differ'), entry('d', 'not_found'), entry('e', 'lookup_failed')],
      attribution });
    ['Checking', 'Found', 'Details differ', 'Not found', 'Lookup failed'].forEach((b, i) => expect(authItem(i).getByText(b)).toBeInTheDocument());
    expect(authItem(4).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    expect(authItem(4).queryByText('Not found')).not.toBeInTheDocument();
    expect(authItem(3).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: attribution.text })).toBeInTheDocument();
  });

  it('puts the search hint under the field, tied to it, with Search below', () => {
    setup();
    const box = screen.getByRole('searchbox', { name: 'Search Indian Kanoon' });
    const describedBy = box.getAttribute('aria-describedby') ?? '';
    const hint = document.getElementById(describedBy);
    expect(hint).not.toBeNull();
    expect(hint).toHaveTextContent('Case name, section or words');
    const button = screen.getByRole('button', { name: 'Search' });
    expect((box as HTMLInputElement).style.width).toBe('100%');
    expect(box.closest('form')?.style.flexDirection).toBe('column');
    expect(box.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(hint!.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('opens and removes an authority by id', async () => {
    const p = setup({ entries: [entry('a', 'found')] });
    await userEvent.click(authItem(0).getByRole('button', { name: 'Open' }));
    expect(p.onOpen).toHaveBeenCalledWith('a');
    await userEvent.click(authItem(0).getByRole('button', { name: 'Remove' }));
    expect(p.onRemove).toHaveBeenCalledWith('a');
    expect(p.onRemove).toHaveBeenCalledTimes(1);
  });

  // Version 1.5: one clear next step, and room above each heading a reader moves to.
  it('marks Search as the one next step and leaves Add link, Add and Next page plain', async () => {
    setup({ entries: [entry('a', 'found')] });
    expect((screen.getByRole('button', { name: 'Search' }) as HTMLElement).className).toContain('btn-primary');
    expect((screen.getByRole('button', { name: 'Add link' }) as HTMLElement).className).not.toContain('btn-primary');
    await search();
    const results = within(await screen.findByRole('list', { name: 'Search results' }));
    expect((results.getByRole('button', { name: 'Add' }) as HTMLElement).className).not.toContain('btn-primary');
    expect((screen.getByRole('button', { name: 'Next page' }) as HTMLElement).className).not.toContain('btn-primary');
  });

  it('gives the three headings of the panel twenty pixels of room above', async () => {
    setup({ entries: [entry('a', 'found')] });
    const room = (name: string): number =>
      Number.parseFloat((screen.getByRole('heading', { name }) as HTMLElement).style.marginTop || '0');
    expect(room('Add from a link')).toBeGreaterThanOrEqual(20);
    expect(room('Authorities')).toBeGreaterThanOrEqual(20);
    await search();
    expect(room('Search results')).toBeGreaterThanOrEqual(20);
  });

  // ---- FX3: duplicate adds and the first page of an empty search -------------

  it('says a judgment already on the list when its search hit is added again', async () => {
    const listed = entry('a', 'found');
    listed.authority.ikDocId = '1234';
    const p = setup({ entries: [listed] });
    await search();
    const results = within(await screen.findByRole('list', { name: 'Search results' }));
    await userEvent.click(results.getByRole('button', { name: 'Add' }));
    expect(p.onAddHit).not.toHaveBeenCalled();
    expect(await screen.findByText('This judgment is already on the list.', { selector: '[role="status"]' })).toBeInTheDocument();
  });

  it('says a judgment already on the list when its pasted link is added again', async () => {
    setup({ onAddLink: vi.fn(async () => ({ ok: true, message: '', alreadyListed: true })) });
    const box = screen.getByRole('textbox', { name: 'Indian Kanoon link' });
    fireEvent.change(box, { target: { value: 'https://indiankanoon.org/doc/1234/' } });
    await userEvent.click(screen.getByRole('button', { name: 'Add link' }));
    expect(await screen.findByText('This judgment is already on the list.', { selector: '[role="status"]' })).toBeInTheDocument();
    expect(box).toHaveValue('https://indiankanoon.org/doc/1234/');
  });

  it('an empty first page says no judgment was found and suggests fewer or other words', async () => {
    setup({ onSearch: vi.fn(async () => ({ ok: true as const, data: { attribution, costMicroUsd: 0,
      permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [] } })) });
    await search('unusual words');
    expect(await screen.findByText('No judgment was found. Try fewer or other words.')).toBeInTheDocument();
    expect(screen.queryByText('No results on this page.')).not.toBeInTheDocument();
  });

  it('an empty later page still says no results on this page', async () => {
    const onSearch = vi.fn(async (_q: string, page: number) => (page === 0 ? okSearch()
      : { ok: true as const, data: { attribution, costMicroUsd: 0,
        permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [] } }));
    setup({ onSearch });
    await search();
    await userEvent.click(await screen.findByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('No results on this page.')).toBeInTheDocument();
  });

  // ---- item 14 of the phone review: the keyboard closes and the results heading comes to the top --------------

  it('closes the keyboard and scrolls Search results to the top after a search that found judgments', async () => {
    const scrolled: Element[] = [];
    const original = HTMLElement.prototype.scrollIntoView;
    const had = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'scrollIntoView');
    const spy = vi.fn(function (this: HTMLElement) { scrolled.push(this); });
    HTMLElement.prototype.scrollIntoView = spy as unknown as typeof original;
    try {
      setup();
      const box = screen.getByRole('searchbox', { name: 'Search Indian Kanoon' });
      // Submitted with the focus in the field, as the phone's Go key does: the keyboard is up when the answer lands.
      fireEvent.change(box, { target: { value: 'transfer' } });
      box.focus();
      fireEvent.submit(box.closest('form')!);
      const heading = await screen.findByRole('heading', { name: 'Search results' });
      expect(document.activeElement, 'the field lets the keyboard go').toBe(document.body);
      expect(scrolled).toEqual([heading]);
      expect(spy).toHaveBeenCalledWith({ block: 'start' });
    } finally {
      if (had) HTMLElement.prototype.scrollIntoView = original;
      else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    }
  });

  it('lands Search results on a whole pixel when scrollIntoView leaves it a fraction past the top', async () => {
    const original = HTMLElement.prototype.scrollIntoView;
    const had = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'scrollIntoView');
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    HTMLElement.prototype.scrollIntoView = vi.fn() as unknown as typeof original;
    // The heading stands 0.4375 px above the screen's top edge after scrollIntoView, as a phone browser left it.
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      const top = this.tagName === 'H3' || this.tagName === 'H2' ? -0.4375 : 0;
      return { top, bottom: top + 20, left: 0, right: 100, x: 0, y: top, width: 100, height: 20, toJSON: () => ({}) } as DOMRect;
    };
    try {
      setup();
      const box = screen.getByRole('searchbox', { name: 'Search Indian Kanoon' });
      fireEvent.change(box, { target: { value: 'transfer' } });
      box.focus();
      fireEvent.submit(box.closest('form')!);
      await screen.findByRole('heading', { name: 'Search results' });
      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(scrollTo).toHaveBeenCalledWith(0, Math.floor(window.scrollY - 0.4375));
    } finally {
      scrollTo.mockRestore();
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      if (had) HTMLElement.prototype.scrollIntoView = original;
      else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    }
  });

  it('leaves the page alone after a search that found nothing', async () => {
    const spy = vi.fn();
    const original = HTMLElement.prototype.scrollIntoView;
    const had = Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'scrollIntoView');
    HTMLElement.prototype.scrollIntoView = spy as unknown as typeof original;
    try {
      setup({ onSearch: vi.fn(async () => ({ ok: true as const, data: { attribution, costMicroUsd: 0,
        permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [] } })) });
      const box = screen.getByRole('searchbox', { name: 'Search Indian Kanoon' });
      box.focus();
      fireEvent.change(box, { target: { value: 'unusual words' } });
      fireEvent.submit(box.closest('form')!);
      await screen.findByText('No judgment was found. Try fewer or other words.');
      expect(spy).not.toHaveBeenCalled();
      expect(document.activeElement, 'the field keeps the keyboard up for another try').toBe(box);
    } finally {
      if (had) HTMLElement.prototype.scrollIntoView = original;
      else delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
    }
  });

  // ---- item 14: an extract folded to three lines, with More and Less ------------------------------------------

  it('folds a long extract to three lines and opens it with More, then closes it with Less', async () => {
    const longSnippet = Array.from({ length: 24 }, (_, i) => `word${i}`).join(' ');
    expect(longSnippet.length).toBeGreaterThan(120);
    const longHit = { ...hit, snippet: longSnippet };
    setup({ onSearch: vi.fn(async () => ({ ok: true as const, data: { attribution, costMicroUsd: 0,
      permissions: { allowModelTransfer: true, allowSessionCache: true }, hits: [longHit] } })) });
    await search();
    const results = await screen.findByRole('list', { name: 'Search results' });
    const extract = within(results).getByText(longSnippet);
    expect(extract.className).toContain('authorities-snippet--clamped');
    const more = within(results).getByRole('button', { name: 'More' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    expect(extract.className).not.toContain('authorities-snippet--clamped');
    expect(within(results).getByRole('button', { name: 'Less' })).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(within(results).getByRole('button', { name: 'Less' }));
    expect(extract.className).toContain('authorities-snippet--clamped');
  });

  it('leaves a short extract without a More button, and keeps the attribution link as it was', async () => {
    setup();
    await search();
    const results = await screen.findByRole('list', { name: 'Search results' });
    expect(within(results).getByText(hit.snippet).className).not.toContain('authorities-snippet--clamped');
    expect(within(results).queryByRole('button', { name: 'More' })).toBeNull();
    expect(within(results).getByRole('button', { name: 'Add' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: attribution.text })).toHaveAttribute('href', attribution.url);
    // The results heading is not turned into a link by the scroll: it is the same plain heading.
    const heading = screen.getByRole('heading', { name: 'Search results' });
    expect(heading.tagName).toBe('H3');
  });

  // Review 15: a short extract can wrap past three lines on a phone. The fold is measured from the box, and More is
  // drawn on the same overflow, so a short extract is never cut with no way to open it.
  it('folds a short extract that wraps to four lines on a phone, with More, and opens it', async () => {
    const shortWrap = 'A short extract that still wraps across more than three lines on a narrow phone panel.';
    expect(shortWrap.length).toBeLessThanOrEqual(120);
    const wrapping = { on: true };
    const restore = installFoldLayout(wrapping, shortWrap);
    try {
      setup({ onSearch: shortWrapHit(shortWrap) });
      await search();
      const results = await screen.findByRole('list', { name: 'Search results' });
      const extract = within(results).getByText(shortWrap);
      expect(extract.className).toContain('authorities-snippet--clamped');
      const more = within(results).getByRole('button', { name: 'More' });
      expect(more).toHaveAttribute('aria-expanded', 'false');
      await userEvent.click(more);
      expect(extract.className).not.toContain('authorities-snippet--clamped');
      expect(within(results).getByRole('button', { name: 'Less' })).toHaveAttribute('aria-expanded', 'true');
      await userEvent.click(within(results).getByRole('button', { name: 'Less' }));
      expect(extract.className).toContain('authorities-snippet--clamped');
      expect(within(results).getByRole('button', { name: 'More' })).toHaveAttribute('aria-expanded', 'false');
    } finally {
      restore();
    }
  });

  it('re-checks the fold on resize and after a late font load, and never folds an extract that fits', async () => {
    const shortWrap = 'A short extract that still wraps across more than three lines on a narrow phone panel.';
    const wrapping = { on: false };
    const restoreLayout = installFoldLayout(wrapping, shortWrap);
    const fonts = installFonts();
    try {
      setup({ onSearch: shortWrapHit(shortWrap) });
      await search();
      const results = await screen.findByRole('list', { name: 'Search results' });
      const extract = within(results).getByText(shortWrap);
      const more = () => within(results).queryByRole('button', { name: 'More' });
      // It fits in three lines: shown whole, no fold, no More.
      expect(extract.className).not.toContain('authorities-snippet--clamped');
      expect(more()).toBeNull();
      // A narrower panel wraps it to four lines: re-checked on resize, the fold and More appear together.
      wrapping.on = true;
      act(() => { window.dispatchEvent(new Event('resize')); });
      expect(extract.className).toContain('authorities-snippet--clamped');
      expect(more()).not.toBeNull();
      // Wider again: it fits, so the fold and More go together.
      wrapping.on = false;
      act(() => { window.dispatchEvent(new Event('resize')); });
      expect(extract.className).not.toContain('authorities-snippet--clamped');
      expect(more()).toBeNull();
      // A late font load widens the text with no resize: re-checked, the fold and More appear.
      wrapping.on = true;
      act(() => { fonts.fire('loadingdone'); });
      expect(extract.className).toContain('authorities-snippet--clamped');
      expect(more()).not.toBeNull();
    } finally {
      fonts.restore();
      restoreLayout();
    }
  });
});
