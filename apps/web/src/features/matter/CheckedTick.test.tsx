// The owner's rule of 14 December 2026: while a preview warns that a part of a name or a phone number can still be read,
// nothing is sent before the advocate ticks "I have checked this". Invented names and numbers only.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { previewMask } from '@arzi/core/masking';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { textOfBody } from '../../drafting/bodyText';
import { SendPreview } from '../sections/SendPreview';
import { MaskPreview } from './MaskPreview';

const PHONE = ['98', '765', '43210'].join('');
const PART = { partyId: 'pb', word: 'Tandakar' };
const body = (text: string): string => JSON.stringify({ task: 'draft_section', facts: [{ id: 'f1', text }] });
const send = (over: Partial<Parameters<typeof SendPreview>[0]> = {}) => ({
  json: body('The order was made.'), outOfDate: false, busy: false, busyReason: null, omitted: null,
  onConfirm: vi.fn(), onCancel: vi.fn(), onRefresh: vi.fn(), ...over,
});
const facts = (text: string, over: Partial<Parameters<typeof MaskPreview>[0]> = {}) => ({
  preview: previewMask(text, { entries: [] }), suggestedNotInRegister: [], onConfirm: vi.fn(), onCancel: vi.fn(),
  onAddName: vi.fn(), onRefresh: vi.fn(), ...over,
});
const confirm = () => screen.getByRole('button', { name: 'Confirm and send' });
const tick = () => screen.getByRole('checkbox', { name: 'I have checked this' });

describe('the tick before sending', () => {
  it('is not asked for when nothing is visible', () => {
    render(<SendPreview {...send()} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(confirm()).toBeEnabled();
  });

  it.each([
    ['a part of a name', send({ visibleParts: [PART] })],
    ['a phone number at the start of a line', send({ json: body(`Call:\n${PHONE} in the evening`) })],
  ])('a section waits for it: %s', async (_what, props) => {
    render(<SendPreview {...props} />);
    expect(confirm()).toBeDisabled();
    await userEvent.click(confirm());
    expect(props.onConfirm).not.toHaveBeenCalled();
    await userEvent.click(tick());
    await userEvent.click(confirm());
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.click(tick());
    expect(confirm()).toBeDisabled();
  });

  it('the facts wait for it, and the number itself is not repeated in the warning', async () => {
    const props = facts(`Call ${PHONE}.`);
    render(<MaskPreview {...props} />);
    expect(confirm()).toBeDisabled();
    expect(screen.getByRole('list', { name: 'Warnings' }).textContent).not.toContain(PHONE);
    tick().focus();
    await userEvent.keyboard(' ');
    expect(confirm()).toBeEnabled();
  });

  it('a tick counts only for the text it was given on', async () => {
    const view = render(<SendPreview {...send({ visibleParts: [PART] })} />);
    await userEvent.click(tick());
    expect(confirm()).toBeEnabled();
    view.rerender(<SendPreview {...send({ visibleParts: [PART], json: body('Another text.') })} />);
    expect(tick()).not.toBeChecked();
    expect(confirm()).toBeDisabled();
    const one = facts(`Call ${PHONE}.`);
    view.rerender(<MaskPreview {...one} />);
    await userEvent.click(tick());
    view.rerender(<MaskPreview {...facts(`Call ${PHONE} now.`)} />);
    expect(confirm()).toBeDisabled();
  });

  it('never opens a preview that is out of date or holds a whole name', async () => {
    const view = render(<SendPreview {...send({ visibleParts: [PART], outOfDate: true })} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(confirm()).toBeDisabled();
    const props = facts(`Call ${PHONE}.`);
    view.rerender(<MaskPreview {...props} preview={{ ...props.preview, unmaskedHits: ['Zorvan Quillfeather'] }} />);
    await userEvent.click(tick());
    expect(confirm()).toBeDisabled();
  });

  it('is asked in Hindi on a Hindi screen', () => {
    const props = send({ json: body(`Call ${PHONE}`) });
    renderHindi(<SendPreview {...props} />);
    expect(screen.getByRole('checkbox', { name: 'मैंने इसे जाँच लिया है' })).toBeInTheDocument();
    // The readable view now shows the masked fact itself (data, not interface words), beside the exact JSON.
    expect(englishLeft(document.body, [props.json, `Call ${PHONE}`])).toEqual([]);
  });

  it('covers the end of a hidden landline when the section preview is handed the real map', async () => {
    const maskMap = { entries: [{ original: '05222345678', token: '[[PARTY_2]]', hidden: true as const }] };
    const json = body('The landline end was 345678.');
    const view = render(<SendPreview {...send({ json })} />);
    expect(confirm()).toBeEnabled();
    view.rerender(<SendPreview {...send({ json, maskMap })} />);
    expect(confirm()).toBeDisabled();
    await userEvent.click(tick());
    expect(confirm()).toBeEnabled();
  });
});

describe('the numbers that a preview warns of', () => {
  const kinds = (text: string) => previewMask(textOfBody(body(text)), { entries: [] }).warnings;
  it.each([`+91 ${PHONE}`, `+91${PHONE}`, `0${PHONE}`, `0091 ${PHONE}`, `${PHONE.slice(0, 5)}.${PHONE.slice(5)}`,
    `${PHONE.slice(0, 5)} ${PHONE.slice(5, 8)} ${PHONE.slice(8)}`, (PHONE.match(/../g) ?? []).join(' '), ['05', '222345678'].join(''),
    `${PHONE.slice(0, 3)} ${PHONE.slice(3, 6)} ${PHONE.slice(6)}`, '९८७६५ ४३२१०',
    ['(05', '22) 2345678'].join(''), ['05', '22-2345678'].join(''), ['(05', '22)2345678'].join('')])('names a telephone number: %s', (text) => {
    expect(kinds(`Mob\n${text}`)).toEqual(['phone']);
  });
  it.each(['Writ Petition No. 1234 of 2024', '12.03.2024', 'Rs. 12,50,000', 'Section 138', 'FIR No. 0123/2024', 'Account 12345678901234', 'Rs. 98,76,54,321', '2023-24 and 2024-25',
    'Sections 65, 66, 67, 68 and 69', '8123 of 2024', '01.02.2024 03.04.2025', '2024-12-14',
    '1a2b3c4d-1234-4567-8901-123456789012'])('names nothing in %s', (text) => {
    expect(kinds(text)).toEqual([]);
  });
});
