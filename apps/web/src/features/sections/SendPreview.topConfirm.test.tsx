// From the second section of a draft on, "Confirm and send" stands at the top of the send sheet as well as at the
// bottom, with one handler. The request body itself says whether a section is the second one on: a section that is
// not the first carries the drafted section before it as its context. While a possible name is listed (in either
// list), or the preview is out of date or busy, the top button stays away. The exact text sent is one press away and
// reads as the request body.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { buildSectionRequest } from '@arzi/core/sections';
import { buildDocRequest } from '../../app/useDrafting';
import { renderHindi } from '../../i18n/testing';
import { SendPreview } from './SendPreview';

const paragraph = (text: string) => ({ id: 'p1', text, factIds: [], basis: 'records' as const });
const draft = (sectionId: SectionDraft['sectionId'], text: string): SectionDraft => ({
  sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: '2030-01-01T00:00:00Z', instruction: null, model: null, promptVersion: null,
    paragraphs: [paragraph(text)] }],
});
// A petition whose Facts and Grounds are already drafted, so Grounds is the second section of the draft.
const MATTER: MatterBodyV1 = {
  ...emptyMatter(),
  bareFacts: 'The order was made on 3 March 2030.',
  facts: [{ id: 'f1', text: 'The order was made on 3 March 2030.', source: 'bare_facts', status: 'confirmed',
    quote: null, createdAt: '2030-01-01T00:00:00Z' }],
  sections: { facts: draft('facts', 'The order was made on 3 March 2030.'),
    grounds: draft('grounds', 'The order was made without notice.') },
};
const bodyOf = (sectionId: 'facts' | 'grounds'): string => JSON.stringify(buildSectionRequest({
  m: MATTER, matterId: 'd-1', sectionId, instruction: null, requestId: 'r-1', passageText: () => null,
  today: '2030-03-03',
}));
// The first section of the draft: its request carries no other section's text.
const FIRST_SECTION = bodyOf('facts');
// The second section: its request carries the drafted Facts as its context.
const SECOND_SECTION = bodyOf('grounds');
const withContext = (context: unknown): string => JSON.stringify({
  task: 'draft_section', matterId: 'd-1', requestId: 'r-1', sectionId: 'facts', context,
});

const confirmButtons = (): HTMLButtonElement[] => Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
  .filter((b) => (b.textContent ?? '').trim() === 'Confirm and send');

const setup = (over: Partial<Parameters<typeof SendPreview>[0]> = {}, hindi = false) => {
  const props = {
    json: SECOND_SECTION, outOfDate: false, busy: false, busyReason: null, omitted: null,
    onConfirm: vi.fn(), onCancel: vi.fn(), onRefresh: vi.fn(), ...over,
  };
  if (hindi) renderHindi(<SendPreview {...props} />);
  else render(<SendPreview {...props} />);
  return props;
};

describe('SendPreview: Confirm and send at the top from the second section on', () => {
  it('keeps one Confirm and send at the bottom for the first section of a draft', () => {
    setup({ json: FIRST_SECTION });
    expect(confirmButtons()).toHaveLength(1);
    const buttons = screen.getAllByRole('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).not.toHaveAttribute('tabindex');
  });

  it('offers it at the top too from the second section on, read from the request body, one handler', () => {
    const props = setup();
    const buttons = screen.getAllByRole<HTMLButtonElement>('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(2);
    const [top, bottom] = buttons;
    const heading = screen.getByRole('heading', { name: 'What will be sent' });
    // The top one comes after the heading and before the body; the bottom one stays at the foot.
    expect(heading.compareDocumentPosition(top!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(top!.compareDocumentPosition(bottom!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(top).not.toHaveAttribute('tabindex');
    expect(bottom).not.toHaveAttribute('tabindex');
    expect(bottom).not.toHaveAttribute('aria-hidden');
    fireEvent.click(top!);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(bottom!);
    expect(props.onConfirm).toHaveBeenCalledTimes(2);
  });

  it('keeps the foot button in the tab order and readable to a screen reader when the top one is shown', () => {
    setup();
    expect(screen.getAllByRole('button', { name: 'Confirm and send' })).toHaveLength(2);
    const [, bottom] = confirmButtons();
    expect(bottom).not.toHaveAttribute('tabindex');
    expect(bottom).not.toHaveAttribute('aria-hidden');
  });

  it('puts the top button out for the same second-section body in each paper type', () => {
    for (const docType of ['petition', 'stay']) {
      cleanup();
      setup({ docType });
      expect(confirmButtons()).toHaveLength(2);
    }
  });

  it('ignores a topConfirm prop on a first-section body', () => {
    setup({ json: FIRST_SECTION, topConfirm: true });
    expect(confirmButtons()).toHaveLength(1);
  });

  it('reads no earlier section from odd context shapes, so the top button stays away', () => {
    const bodies = [
      withContext([]),
      withContext([{ sectionId: 'facts', paragraphs: [{ id: 'p1', text: '   ', factIds: [] }] }]),
      withContext([null, 5, 'facts', { paragraphs: [null, { text: 7 }, { text: '' }] }]),
      withContext([{ paragraphs: 'The order was made on 3 March 2030.' }]),
      withContext(null),
      '{"task":"draft_section","matterId":"d-1","requestId":"r-1","sectionId":"grounds"',
    ];
    for (const json of bodies) {
      cleanup();
      setup({ json, topConfirm: true });
      expect(confirmButtons()).toHaveLength(1);
    }
  });

  it('leaves the top button out while a possible name in the text is listed, so the advocate passes it first', () => {
    const onHideWord = vi.fn(() => null);
    const props = setup({ possibleNames: ['Ramesh'], possibleNamesTotal: 1, onHideWord });
    expect(screen.getByRole('heading', { name: 'Possible names in your text' })).toBeInTheDocument();
    expect(confirmButtons()).toHaveLength(1);
    const only = screen.getAllByRole('button', { name: 'Confirm and send' })[0]!;
    const list = screen.getByRole('list', { name: 'Possible names in your text' });
    expect(list.compareDocumentPosition(only) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(only).not.toHaveAttribute('tabindex');
    fireEvent.click(only);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(onHideWord).not.toHaveBeenCalled();
  });

  it('leaves the top button out while possible names from the answers are listed, so the advocate passes it first', () => {
    const onAddName = vi.fn();
    const props = setup({ suggestedNotInRegister: ['Ramesh'], onAddName });
    const heading = screen.getByRole('heading', { name: 'Possible names, please check' });
    expect(screen.getByRole('button', { name: 'Add Ramesh to register' })).toBeInTheDocument();
    expect(confirmButtons()).toHaveLength(1);
    const only = screen.getAllByRole('button', { name: 'Confirm and send' })[0]!;
    expect(heading.compareDocumentPosition(only) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(only).not.toHaveAttribute('tabindex');
    // The tick over the suggested names comes first; pressing the foot button before it sends nothing.
    expect((only as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(only);
    expect(props.onConfirm).not.toHaveBeenCalled();
    expect(onAddName).not.toHaveBeenCalled();
  });

  it('names no top button when the preview is out of date, so Make the preview again is the way on', () => {
    setup({ outOfDate: true });
    expect(screen.getByText(/changed after this preview/)).toBeTruthy();
    expect(confirmButtons()).toHaveLength(1);
    const buttons = screen.getAllByRole('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Make the preview again' })).toBeInTheDocument();
  });

  it('names no top button while a call is running, and says why at the foot', () => {
    const reason = 'The facts are being read out of the order. Wait for that to finish, then send this section.';
    setup({ busy: true, busyReason: reason });
    expect(confirmButtons()).toHaveLength(1);
    const buttons = screen.getAllByRole('button', { name: 'Confirm and send' });
    expect(buttons).toHaveLength(1);
    expect((buttons[0] as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain('The facts are being read out of the order');
  });

  it('opens the exact text with one press and it reads as the request body', () => {
    setup();
    const fold = screen.getByRole('button', { name: 'View exact technical text' });
    expect(fold).toHaveAttribute('aria-expanded', 'false');
    const before = screen.getByLabelText('Body to be sent');
    expect(before.closest('[hidden]')).not.toBeNull();
    fireEvent.click(fold);
    expect(fold).toHaveAttribute('aria-expanded', 'true');
    const shown = screen.getByLabelText('Body to be sent');
    expect(shown.closest('[hidden]')).toBeNull();
    expect(shown.textContent).toBe(SECOND_SECTION);
  });

  it('offers the top button for the second section of an injunction application whose context is empty', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'injunction_application',
      facts: [{ id: 'f1', text: 'The defendant threatens to sell the disputed plot.', source: 'advocate',
        status: 'confirmed', quote: null, createdAt: '2030-01-01T00:00:00Z' }],
      sections: { brief_facts: draft('brief_facts' as SectionDraft['sectionId'], 'The plot is jointly held.'),
        prima_facie_case: draft('prima_facie_case' as SectionDraft['sectionId'], 'There is a strong prima facie case.') } };
    const json = JSON.stringify(buildDocRequest({ matter: m, matterId: 'd-1', docType: 'injunction_application',
      sectionId: 'prima_facie_case', instruction: null, requestId: 'r-1', passageText: () => null, today: '2030-03-03' }));
    expect(JSON.parse(json).context).toEqual([]);
    setup({ json });
    expect(confirmButtons()).toHaveLength(2);
  });

  it('offers the top button for Grounds when Facts is not drafted yet, so its context is empty', () => {
    const m: MatterBodyV1 = { ...emptyMatter(), bareFacts: 'The order was made on 3 March 2030.',
      facts: [{ id: 'f1', text: 'The order was made on 3 March 2030.', source: 'bare_facts', status: 'confirmed',
        quote: null, createdAt: '2030-01-01T00:00:00Z' }],
      sections: { grounds: draft('grounds', 'The order was made without notice.') } };
    const json = JSON.stringify(buildSectionRequest({ m, matterId: 'd-1', sectionId: 'grounds', instruction: null,
      requestId: 'r-1', passageText: () => null, today: '2030-03-03' }));
    expect(JSON.parse(json).context).toEqual([]);
    setup({ json });
    expect(confirmButtons()).toHaveLength(2);
  });

  it('leaves the top button out while the tick waits for a visible name part, so the foot shows why', () => {
    setup({ visibleParts: [{ partyId: 'p1', word: 'Zorvan' }],
      parties: [{ id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
      onHidePart: vi.fn() });
    expect(confirmButtons()).toHaveLength(1);
  });

  it('reads the top button in Hindi with the words of the bottom one', () => {
    setup({}, true);
    const all = screen.getAllByRole('button', { name: 'पुष्टि करके भेजें' });
    expect(all).toHaveLength(2);
    expect(all[0]).not.toHaveAttribute('tabindex');
    expect(all[1]).not.toHaveAttribute('tabindex');
    cleanup();
  });
});
