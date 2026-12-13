// The annexure check read in Hindi: the heading, the columns, the button and the severity words in Devanagari, while the
// labels, the status words and the queries that arrive through props stay exactly as the report holds them.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { AnnexureReport, AnnexureStatus } from '@arzi/core/export';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { AnnexureCheckPanelProps } from '../../contract45';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { AnnexureCheckPanel } from './AnnexureCheckPanel';

const statusText = (s: AnnexureStatus) => `Made-up status ${s.replace(/_/g, ' ')}`;
const QUERY = 'Please attach the order referred to in paragraph 3.';
const OTHER_QUERY = 'Add this annexure to the list.';
const QUESTION = 'Is every made-up page numbered?';
const LOOK_AT = 'Every page';
const report: AnnexureReport = { complete: false, items: [
  { annexureId: 'an-1', label: 'Made-up A-1', status: 'attached', referencedIn: [], query: null },
  { annexureId: 'an-2', label: 'Made-up A-2', status: 'not_attached',
    referencedIn: [{ sectionId: 'facts', paragraphId: 'f-3' }], query: QUERY },
  { annexureId: null, label: 'Made-up A-3', status: 'referenced_not_listed', referencedIn: [], query: OTHER_QUERY },
] };

// Every word here came from the report, the defect list or the test itself, never from the screen.
// Longest first: a word removed from the text cannot leave a shorter one behind.
const DATA = ['Made-up status referenced not listed', 'Made-up status not attached', 'Made-up status attached',
  'Made-up A-1', 'Made-up A-2', 'Made-up A-3', 'attached', 'not attached', 'referenced not listed',
  QUERY, OTHER_QUERY, QUESTION, LOOK_AT, 'Is the made-up affidavit signed?', 'Last page'];

const panel = (over: Partial<AnnexureCheckPanelProps> = {}) => {
  const props: AnnexureCheckPanelProps = { report, statusText: vi.fn(statusText), defects: [], onOpenAnnexures: vi.fn(), ...over };
  return { props, element: <AnnexureCheckPanel {...props} /> };
};
const allowed = () => englishLeft(document.body, DATA);

describe('AnnexureCheckPanel in Hindi', () => {
  it('heads the table, its columns and its button in Hindi, with only the report data in English', () => {
    const { element } = panel();
    renderHindi(element);
    const table = screen.getByRole('table', { name: 'अनुलग्नक की जाँच' });
    for (const h of ['अनुलग्नक', 'स्थिति', 'प्रश्न']) expect(within(table).getByRole('columnheader', { name: h })).toBeInTheDocument();
    const row = within(table).getByText('Made-up A-2').closest('tr') as HTMLElement;
    expect(row).toHaveTextContent(statusText('not_attached'));
    expect(row).toHaveTextContent(QUERY);
    expect(screen.getByRole('button', { name: 'अनुलग्नक खोलें' })).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('says in Hindi that there is nothing to check, and shows no table', () => {
    const { element } = panel({ report: { items: [], complete: true } });
    renderHindi(element);
    expect(screen.getByText('जाँचने के लिए कोई अनुलग्नक नहीं है।')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('lists the registry defects in Hindi words, with the questions as the checklist holds them', () => {
    const { element } = panel({ defects: [
      { id: 'd-1', question: QUESTION, lookAt: LOOK_AT, severity: 'fix' },
      { id: 'd-2', question: 'Is the made-up affidavit signed?', lookAt: 'Last page', severity: 'stop' }] });
    renderHindi(element);
    expect(screen.getByRole('heading', { name: 'रजिस्ट्री की त्रुटियाँ' })).toBeInTheDocument();
    const entries = within(screen.getByRole('list', { name: 'रजिस्ट्री की त्रुटियाँ' })).getAllByRole('listitem');
    expect(entries).toHaveLength(2);
    expect(entries[0]).toHaveTextContent(QUESTION);
    expect(entries[0]).toHaveTextContent(LOOK_AT);
    expect(within(entries[0] as HTMLElement).getByText('ठीक करें')).toBeInTheDocument();
    expect(within(entries[1] as HTMLElement).getByText('रोकें')).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('says nothing about defects when the list is empty', () => {
    const { element } = panel();
    renderHindi(element);
    expect(screen.queryByRole('heading', { name: 'रजिस्ट्री की त्रुटियाँ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('opens the annexures with exactly the call the English screen makes', async () => {
    const hindi = panel();
    renderHindi(hindi.element);
    await userEvent.click(screen.getByRole('button', { name: 'अनुलग्नक खोलें' }));
    const inHindi = vi.mocked(hindi.props.onOpenAnnexures).mock.calls.length;
    cleanup();

    const english = panel();
    render(english.element);
    await userEvent.click(screen.getByRole('button', { name: 'Open annexures' }));
    expect(inHindi).toBe(vi.mocked(english.props.onOpenAnnexures).mock.calls.length);
  });

  it('reads the same report in the other language after a change, and its data stays as it is', async () => {
    const Wrapper = ({ children }: { children: ReactNode }) => {
      const [lang, setLang] = useState<UiLang>('hi');
      return (
        <UiLangProvider value={lang}>
          {children}
          <button type="button" onClick={() => setLang(lang === 'hi' ? 'en' : 'hi')}>toggle-language</button>
        </UiLangProvider>
      );
    };
    const { element } = panel();
    render(<Wrapper>{element}</Wrapper>);
    expect(screen.getByRole('table', { name: 'अनुलग्नक की जाँच' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'toggle-language' }));
    const table = screen.getByRole('table', { name: 'Annexure check' });
    expect(within(table).getByRole('columnheader', { name: 'Query' })).toBeInTheDocument();
    expect(within(table).getByText('Made-up A-1')).toBeInTheDocument();
    expect(within(table).getByText(statusText('not_attached'))).toBeInTheDocument();
  });

  it('names the status of each row through the same status words as in English', () => {
    const hindi = panel();
    renderHindi(hindi.element);
    const inHindi = vi.mocked(hindi.props.statusText).mock.calls.map((call) => call[0]);
    cleanup();

    const english = panel();
    render(english.element);
    expect(inHindi).toEqual(vi.mocked(english.props.statusText).mock.calls.map((call) => call[0]));
  });
});
