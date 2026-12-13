// The import panel read in Hindi: the whole screen in Devanagari except the types and texts the props carry, the same
// values reported as in English, and a language change keeps the pasted text.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { ImportResult } from '@arzi/core/export';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { ImportPanelProps } from '../../contract45';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { ImportPanel } from './ImportPanel';

const accept = ['.made', '.up', 'text/x-made-up'];
// The words of a result arrive from the workspace, so they are data here and stay in English.
const resultText = (k: ImportResult['messageKey']) => `Made-up result ${k.replace(/_/g, ' ')}.`;
const pdfResult: ImportResult = { kind: 'pdf', text: '', paragraphCount: 0,
  annexure: { description: 'Made-up order', scanned: false }, messageKey: 'pdf_attached_not_read' };
const textResult: ImportResult = { ...pdfResult, kind: 'txt', text: 'x', paragraphCount: 1, annexure: null, messageKey: 'imported' };

const DATA = [...accept, 'PDF', '.pdf', 'Made-up result pdf attached not read.', 'Made-up result imported.',
  'Made-up failure text.', 'Mirel Tandakar filed it.', 'Zorvan Quillfeather notes.made', 'Word'];

const panel = (over: Partial<ImportPanelProps> = {}) => {
  const props: ImportPanelProps = { accept, busy: false, error: null, lastResult: null, resultText: vi.fn(resultText),
    onPick: vi.fn(), onPaste: vi.fn(), pending: false, onResolvePending: vi.fn(), ...over };
  return { props, element: <ImportPanel {...props} /> };
};
const allowed = () => englishLeft(document.body, DATA);

describe('ImportPanel in Hindi', () => {
  it('reads in Hindi with nothing waiting and no result yet', () => {
    const { element } = panel();
    renderHindi(element);
    expect(screen.getByRole('heading', { name: 'पाठ आयात करें' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'पाठ चिपकाएँ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'चिपकाया पाठ आयात करें' })).toBeInTheDocument();
    expect(screen.getByLabelText('फ़ाइल चुनें')).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('reports the pasted text exactly as the English screen does', async () => {
    const hindi = panel();
    renderHindi(hindi.element);
    await userEvent.type(screen.getByRole('textbox', { name: 'पाठ चिपकाएँ' }), 'Mirel Tandakar filed it.');
    await userEvent.click(screen.getByRole('button', { name: 'चिपकाया पाठ आयात करें' }));
    const inHindi = vi.mocked(hindi.props.onPaste).mock.calls.at(-1);
    cleanup();

    const english = panel();
    render(english.element);
    await userEvent.type(screen.getByRole('textbox', { name: 'Paste text' }), 'Mirel Tandakar filed it.');
    await userEvent.click(screen.getByRole('button', { name: 'Import pasted text' }));
    expect(inHindi).toEqual(vi.mocked(english.props.onPaste).mock.calls.at(-1));
  });

  it('imports nothing when only blank space was typed, in Hindi', async () => {
    const { props, element } = panel();
    renderHindi(element);
    await userEvent.type(screen.getByRole('textbox', { name: 'पाठ चिपकाएँ' }), '    ');
    await userEvent.click(screen.getByRole('button', { name: 'चिपकाया पाठ आयात करें' }));
    expect(props.onPaste).not.toHaveBeenCalled();
    expect(allowed()).toEqual([]);
  });

  it('is busy in Hindi: both controls are closed and nothing else is said', () => {
    const { element } = panel({ busy: true });
    renderHindi(element);
    expect(screen.getByRole('button', { name: 'चिपकाया पाठ आयात करें' })).toBeDisabled();
    expect(screen.getByLabelText('फ़ाइल चुनें')).toBeDisabled();
    expect(allowed()).toEqual([]);
  });

  it('shows the result word the workspace gave it and the error in Hindi chrome', () => {
    const { element } = panel({ lastResult: textResult, error: 'Made-up failure text.' });
    renderHindi(element);
    expect(screen.getByRole('status')).toHaveTextContent('Made-up result imported.');
    expect(screen.getByRole('alert')).toHaveTextContent('Made-up failure text.');
    expect(allowed()).toEqual([]);
  });

  it('asks in Hindi whether to keep the waiting text, and says a PDF is only listed', () => {
    const { element } = panel({ pending: true, lastResult: pdfResult });
    renderHindi(element);
    expect(screen.getByRole('heading', { name: 'पाठ प्रतीक्षा में है' })).toBeInTheDocument();
    expect(screen.getByText('ऐप PDF नहीं रखता। यह अनुलग्नकों की सूची में एक पंक्ति जोड़ता है; दायर करते समय फ़ाइल आप खुद जोड़ें।'))
      .toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'आयात किया पाठ रखें' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'आयात किया पाठ हटाएँ' })).toBeInTheDocument();
    expect(allowed()).toEqual([]);
  });

  it('keeps and discards with exactly the values the English screen reports', async () => {
    const hindi = panel({ pending: true, lastResult: pdfResult });
    renderHindi(hindi.element);
    await userEvent.click(screen.getByRole('button', { name: 'आयात किया पाठ रखें' }));
    await userEvent.click(screen.getByRole('button', { name: 'आयात किया पाठ हटाएँ' }));
    const inHindi = vi.mocked(hindi.props.onResolvePending).mock.calls;
    cleanup();

    const english = panel({ pending: true, lastResult: pdfResult });
    render(english.element);
    await userEvent.click(screen.getByRole('button', { name: 'Keep imported text' }));
    await userEvent.click(screen.getByRole('button', { name: 'Discard imported text' }));
    expect(inHindi).toEqual(vi.mocked(english.props.onResolvePending).mock.calls);
  });

  it('keeps the pasted text when the language changes while the panel is open', async () => {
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
    await userEvent.type(screen.getByRole('textbox', { name: 'पाठ चिपकाएँ' }), 'Mirel Tandakar filed it.');
    await userEvent.click(screen.getByRole('button', { name: 'toggle-language' }));
    expect(screen.getByRole('textbox', { name: 'Paste text' })).toHaveValue('Mirel Tandakar filed it.');
  });
});
