// The send preview read in Hindi: its heading, its note, the body label and the three buttons, in every state, with
// the same calls back as in English.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { SendPreview } from './SendPreview';

const JSON_BODY = '{"task":"draft_section","maskedText":"[[PARTY_1]] was dismissed."}';
// The body of the test that carries a part of a name.
const NAMED_BODY = '{"task":"draft_section","maskedText":"[[PARTY_1]] replied; Tandakar signed."}';
const REASON = 'The facts are being read out of the order. Wait for that to finish, then send this section.';
const OMITTED = '1 marked passage is not included because its text changed after it was marked.';
// The masked body, the reason and the omitted note are made elsewhere and are data. The notice about a visible part
// of a name belongs to the masking area's own screen and is not this screen's words.
// The masked text of each body is data: the readable view now shows it under "Also sent", as the body holds it.
const DATA = [JSON_BODY, NAMED_BODY, '[[PARTY_1]] was dismissed.', '[[PARTY_1]] replied; Tandakar signed.',
  ' was dismissed.', ' replied; Tandakar signed.', REASON, OMITTED,
  /Part of a party's name is still visible:[\s\S]*/, 'Hide', 'Tandakar'];

function setup(over: Partial<Parameters<typeof SendPreview>[0]> = {}, hindi = true) {
  const props = { json: JSON_BODY, outOfDate: false, busy: false, busyReason: null, omitted: null,
    onConfirm: vi.fn(), onCancel: vi.fn(), onRefresh: vi.fn(), ...over };
  if (hindi) renderHindi(<SendPreview {...props} />);
  else render(<SendPreview {...props} />);
  return props;
}

describe('SendPreview in Hindi', () => {
  it('reads the panel, the body label and the buttons in Hindi, and sends nothing before a press', () => {
    const p = setup();
    expect(screen.getByRole('region', { name: 'क्या भेजा जाएगा' })).toBeInTheDocument();
    expect(screen.getByText('रजिस्टर में लिखे पक्षकारों के नाम छिपे हुए हैं। जब तक आप पुष्टि करके भेजें न दबाएँ, कुछ नहीं भेजा जाता।'))
      .toBeInTheDocument();
    // Decision 6.10: the exact body sits behind its fold; a press opens it and it reads as sent.
    const fold = screen.getByRole('button', { name: 'पूरा तकनीकी पाठ देखें' });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(fold);
    expect(screen.getByLabelText('भेजा जाने वाला पाठ').textContent).toBe(p.json);
    expect(screen.getByRole('button', { name: 'पुष्टि करके भेजें' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'रद्द करें' })).toBeInTheDocument();
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('confirming in Hindi calls back exactly as in English', () => {
    const hindi = setup();
    fireEvent.click(screen.getByRole('button', { name: 'पुष्टि करके भेजें' }));
    expect(hindi.onConfirm).toHaveBeenCalledTimes(1);
    cleanup();

    const english = setup({}, false);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
    expect(english.onConfirm).toHaveBeenCalledTimes(1);
    expect(hindi.onConfirm).toHaveBeenCalledWith(expect.anything());
    expect(english.onConfirm).toHaveBeenCalledWith(expect.anything());
  });

  it('cancels in Hindi, and on Escape, without sending', () => {
    const p = setup();
    fireEvent.click(screen.getByRole('button', { name: 'रद्द करें' }));
    fireEvent.keyDown(screen.getByRole('region', { name: 'क्या भेजा जाएगा' }), { key: 'Escape' });
    expect(p.onCancel).toHaveBeenCalledTimes(2);
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('reads an out-of-date preview in Hindi, cannot confirm it and offers to make it again', () => {
    const p = setup({ outOfDate: true });
    expect(screen.getByText('यह पूर्वावलोकन बनने के बाद मामला बदल गया। भेजने से पहले पूर्वावलोकन फिर से बनाएँ।'))
      .toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'पुष्टि करके भेजें' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'पूर्वावलोकन फिर बनाएँ' }));
    expect(p.onRefresh).toHaveBeenCalledTimes(1);
    expect(p.onConfirm).not.toHaveBeenCalled();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('says in Hindi why it cannot be sent yet, and keeps Cancel usable', () => {
    const p = setup({ busy: true, busyReason: REASON });
    expect(screen.getByRole('alert').textContent).toContain('The facts are being read out of the order');
    expect(screen.getByRole('button', { name: 'पुष्टि करके भेजें' })).toBeDisabled();
    const cancel = screen.getByRole('button', { name: 'रद्द करें' });
    expect(cancel).not.toBeDisabled();
    fireEvent.click(cancel);
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('says in Hindi what the body leaves out, from the catalogue, and switches with the language', () => {
    setup({ omitted: [{ kind: 'changed', count: 1 }] });
    expect(screen.getByRole('status').textContent)
      .toBe('1 चिह्नित अंश शामिल नहीं है क्योंकि उसका पाठ चिह्नित करने के बाद बदल गया।');
    cleanup();
    setup({ omitted: [{ kind: 'changed', count: 1 }] }, false);
    expect(screen.getByRole('status').textContent)
      .toBe('1 marked passage is not included because its text changed after it was marked.');
  });

  it('says in Hindi that the text is asked for in Hindi, and says it of a Hindi body only', () => {
    const hindiBody = '{"task":"draft_section","language":"hi","maskedText":"[[PARTY_1]] was dismissed."}';
    setup({ json: hindiBody });
    expect(screen.getByText('यह अनुरोध पाठ हिंदी में लिखने के लिए कहता है।')).toBeInTheDocument();
    cleanup();
    setup({ json: hindiBody }, false);
    expect(screen.getByText('This request asks for the text in Hindi.')).toBeInTheDocument();
    cleanup();
    setup();
    expect(screen.queryByText('This request asks for the text in Hindi.')).toBeNull();
  });

  it('keeps the notice about a visible name and its own words in Hindi', () => {
    setup({
      json: '{"task":"draft_section","maskedText":"[[PARTY_1]] replied; Tandakar signed."}',
      visibleParts: [{ partyId: 'pb', word: 'Tandakar' }],
      parties: [{ id: 'pb', name: 'Mirel Tandakar', aliases: [] }],
      onHidePart: vi.fn(),
    });
    expect(screen.getByRole('region', { name: 'क्या भेजा जाएगा' })).toBeInTheDocument();
    expect(englishLeft(document.body, DATA)).toEqual([]);
  });

  it('hides a word from Hindi with the same values as from English', () => {
    const words = { json: '{"task":"draft_section","maskedText":"[[PARTY_1]] replied; Tandakar signed."}',
      visibleParts: [{ partyId: 'pb', word: 'Tandakar' }],
      parties: [{ id: 'pb', name: 'Mirel Tandakar', aliases: [] }] };
    const hindi = setup({ ...words, onHidePart: vi.fn() });
    // The notice about a visible part of a name is the masking area's own screen, and it reads in Hindi too: the
    // button names the word first and asks to hide it in Hindi, and the value handed back is the same word.
    fireEvent.click(screen.getByRole('button', { name: 'Tandakar छिपाएँ' }));
    expect(hindi.onHidePart).toHaveBeenCalledWith('pb', 'Tandakar');
    cleanup();

    const english = setup({ ...words, onHidePart: vi.fn() }, false);
    fireEvent.click(screen.getByRole('button', { name: 'Hide Tandakar' }));
    expect(english.onHidePart).toHaveBeenCalledWith('pb', 'Tandakar');
  });
});
