// The judgment viewer read in Hindi, in every state it has. The judgment text, the title and the attribution are
// data: they arrive from props and stay exactly as they came.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import type { JudgmentViewerProps } from '../../contract';
import type { Authority, AuthorityPassage } from '@arzi/core/citations';
import type { UiLang } from '@arzi/core/signaturesNext';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';

const modPath = './JudgmentViewer';
const { JudgmentViewer } = (await import(/* @vite-ignore */ modPath)) as { JudgmentViewer: ComponentType<JudgmentViewerProps> };

const authority: Authority = { id: 'au1', ikDocId: '77', title: 'Quillfeather v. Tandakar', citation: 'Test citation', court: 'Test court',
  date: null, fetchedAt: '2026-01-01T00:00:00.000Z' };
const text = 'The petitioner challenged the transfer order. The court held that the order was arbitrary.';
const attribution = { text: 'Text from a test source', url: 'https://example.com/terms' };
// The one passage the tests mark, and the judgment text on either side of it: that text is data, shown as it came.
const MARKED = { start: text.indexOf('transfer order'), end: text.indexOf('transfer order') + 'transfer order'.length };
const data = [authority.title, authority.citation, authority.court, text, attribution.text, 'transfer order',
  text.slice(0, MARKED.start), text.slice(MARKED.end)];

function setup(over: Partial<JudgmentViewerProps> = {}) {
  const props: JudgmentViewerProps = { authority, text, status: 'ready', passages: [], attribution, onMark: vi.fn(),
    onRemovePassage: vi.fn(), onRetry: vi.fn(), ...over };
  const view = renderHindi(<JudgmentViewer {...props} />);
  return { props, view };
}
const nothingInEnglish = (view: { container: HTMLElement }): void => {
  expect(englishLeft(view.container, data)).toEqual([]);
};
function select(container: HTMLElement, part: string) {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const i = (n.textContent ?? '').indexOf(part);
    if (i >= 0) {
      const r = document.createRange();
      r.setStart(n, i); r.setEnd(n, i + part.length);
      const s = window.getSelection()!; s.removeAllRanges(); s.addRange(r);
      return;
    }
  }
  throw new Error('text not found');
}
// Fifty marked passages of the same words, so the limit notice and the disabled button show.
const passage = (i: number): AuthorityPassage => ({ id: `ps${i}`, start: MARKED.start, end: MARKED.end, sha256: 'ab'.repeat(32) });
const fifty = (): AuthorityPassage[] => Array.from({ length: 50 }, (_, i) => passage(i));
afterEach(() => vi.restoreAllMocks());

describe('JudgmentViewer in Hindi', () => {
  it('shows the text, the marks and the attribution with no English left', () => {
    const { view } = setup({ passages: [passage(1)] });
    expect(screen.getByRole('heading', { name: authority.title })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'निर्णय का पाठ' }).textContent).toBe(text);
    expect(screen.getByRole('button', { name: 'अंश चिह्नित करें' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'चिह्नित अंश' })).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'चिह्नित अंश' })).getByRole('button', { name: 'अंश हटाएँ' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: attribution.text })).toHaveAttribute('href', attribution.url);
    nothingInEnglish(view);
  });

  it('loads, fails, is missing and is not permitted, all in Hindi', () => {
    for (const [status, words] of [
      ['loading', 'निर्णय लोड हो रहा है'],
      ['lookup_failed', 'जाँच विफल रही'],
      ['not_found', 'नहीं मिला'],
      ['not_permitted', 'शर्तें यह पाठ दिखाने की अनुमति नहीं देतीं'],
    ] as const) {
      const { view } = setup({ status, text: null });
      expect(screen.getByText(words)).toBeInTheDocument();
      nothingInEnglish(view);
      view.unmount();
    }
  });

  it('adds the sentence each failed state needs, in Hindi', () => {
    const missing = setup({ status: 'not_found', text: null });
    expect(screen.getByText('हवाला जाँचें या निर्णय को लिंक से जोड़ें।')).toBeInTheDocument();
    nothingInEnglish(missing.view);
    missing.view.unmount();
    const blocked = setup({ status: 'not_permitted' });
    expect(screen.getByText('केवल ऊपर दिया हवाला और विवरण दिखाए गए हैं।')).toBeInTheDocument();
    expect(blocked.view.container.querySelector('mark')).toBeNull();
    nothingInEnglish(blocked.view);
  });

  it('marks the selected passage with the same offsets as in English', () => {
    const p = setup();
    select(screen.getByRole('region', { name: 'निर्णय का पाठ' }), 'the order was arbitrary');
    fireEvent.click(screen.getByRole('button', { name: 'अंश चिह्नित करें' }));
    const start = text.indexOf('the order was arbitrary');
    expect(p.props.onMark).toHaveBeenCalledWith(start, start + 'the order was arbitrary'.length);
  });

  it('removes a passage and retries a failed lookup in Hindi', async () => {
    const p = setup({ passages: [passage(1)] });
    await userEvent.click(within(screen.getByRole('list', { name: 'चिह्नित अंश' })).getByRole('button', { name: 'अंश हटाएँ' }));
    expect(p.props.onRemovePassage).toHaveBeenCalledWith('ps1');
    p.view.unmount();

    const failed = setup({ status: 'lookup_failed', text: null });
    await userEvent.click(screen.getByRole('button', { name: 'दोबारा कोशिश करें' }));
    expect(failed.props.onRetry).toHaveBeenCalledTimes(1);
  });

  it('says the limit of marked passages is reached in Hindi', () => {
    const { view } = setup({ passages: fifty() });
    expect(screen.getByText('50 चिह्नित अंशों की सीमा पूरी हो गई है।')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'अंश चिह्नित करें' })).toBeDisabled();
    nothingInEnglish(view);
  });

  it('the marking helper reads in Hindi and names the button in Hindi', () => {
    setup();
    const hint = screen.getByText('निर्णय में शब्द चुनें, फिर "अंश चिह्नित करें" दबाएँ।');
    expect(hint).toHaveTextContent('निर्णय में शब्द चुनें');
    expect(hint).toHaveTextContent('अंश चिह्नित करें');
  });

  it('keeps the same text on the screen when the language changes while it is open', () => {
    const Harness = ({ children }: { children: ReactNode }) => {
      const [lang, setLang] = useState<UiLang>('en');
      switchTo = setLang;
      return <UiLangProvider value={lang}>{children}</UiLangProvider>;
    };
    render(<JudgmentViewer authority={authority} text={text} status="ready" passages={[]} attribution={null}
      onMark={() => {}} onRemovePassage={() => {}} onRetry={() => {}} />, { wrapper: Harness });
    expect(screen.getByRole('region', { name: 'Judgment text' }).textContent).toBe(text);
    act(() => switchTo('hi'));
    expect(screen.getByRole('region', { name: 'निर्णय का पाठ' }).textContent).toBe(text);
    expect(screen.getByRole('button', { name: 'अंश चिह्नित करें' })).toBeInTheDocument();
  });
});

let switchTo: (lang: UiLang) => void = () => {};
