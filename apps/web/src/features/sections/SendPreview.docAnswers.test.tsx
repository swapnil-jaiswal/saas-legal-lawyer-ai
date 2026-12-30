// Document-type answers (matter.docAnswers) go through the same send preview as the other answers: an unregistered name
// and a phone-like number in one of them are warned about, the advocate's tick is needed, and the relay request is the
// masked body only after the tick.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { MatterBodyV1 } from '@arzi/core/matter';
import { buildMaskMapFromParties } from '@arzi/core/masking';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildOutgoing } from '../../drafting/outgoing';
import { buildDocRequest } from '../../app/useDrafting';
import { outgoingNamesNotInRegister } from '../../drafting/docAnswerNames';
import { SendPreview } from './SendPreview';

const AT = '2026-12-21T10:00:00.000Z';
// A phone-like fixture, built in pieces as the other mask tests build theirs.
const PHONE = ['98', '765', '43210'].join('');

const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' }],
  facts: [{ id: 'f1', text: 'The party died during the pendency of the appeal.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [],
  confirmations: [], docTypeId: 'substitution_application', ...over,
});

const DOC = 'substitution_application' as const;

// The body that the send path builds and masks, exactly as the drafting screen builds it.
const sentBody = (m: MatterBodyV1) => {
  const map = buildMaskMapFromParties(m.parties);
  const request = buildDocRequest({ matter: m, matterId: 'd1', docType: DOC, sectionId: 'application',
    instruction: null, requestId: 'r-1', passageText: () => null });
  return { map, built: buildOutgoing('model', request as never, map) };
};

const renderPreview = (json: string, over: Partial<Parameters<typeof SendPreview>[0]> = {}) => {
  const onConfirm = vi.fn();
  render(<SendPreview json={json} outOfDate={false} busy={false} busyReason={null} omitted={null}
    onConfirm={onConfirm} onCancel={vi.fn()} onRefresh={vi.fn()} {...over} />);
  return { onConfirm };
};

describe('document-type answers in the send preview', () => {
  const answers = {
    deceased_party: 'Mirel Tandakar',
    legal_representatives: `Ravi Shankar Pillai, phone ${PHONE}`,
  };

  it('finds the unregistered names in the typed answers, and not the registered ones', () => {
    const m = matter({ docAnswers: { ...answers, deceased_party: 'Zorvan Quillfeather' } });
    const def = definitionFor(DOC);
    expect(outgoingNamesNotInRegister(def, m, ['Zorvan Quillfeather'])).toContain('Ravi Shankar Pillai');
    expect(outgoingNamesNotInRegister(def, m, ['Zorvan Quillfeather'])).not.toContain('Zorvan Quillfeather');
  });

  it('warns about an unregistered name in a document-type answer and asks for the tick before anything is sent', () => {
    const m = matter({ docAnswers: { legal_representatives: 'Ravi Shankar Pillai' } });
    const { built } = sentBody(m);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const suggested = outgoingNamesNotInRegister(definitionFor(DOC), m, ['Zorvan Quillfeather']);
    const onAddName = vi.fn();
    const { onConfirm } = renderPreview(built.body.json, { suggestedNotInRegister: suggested, onAddName });
    expect(screen.getByRole('heading', { name: 'Possible names, please check' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add Ravi Shankar Pillai to register' })).toBeTruthy();
    const confirm = screen.getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement;
    expect(screen.getByRole('heading', { name: 'Possible names, please check' })
      .compareDocumentPosition(confirm) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(confirm.disabled).toBe(true);
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    cleanup();
  });

  it('warns about a phone-like number in a document-type answer, and sends only after the tick', () => {
    const m = matter({ docAnswers: { legal_representatives: `Advocate office, phone ${PHONE}` } });
    const { built } = sentBody(m);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const { onConfirm } = renderPreview(built.body.json, { maskMap: buildMaskMapFromParties(m.parties) });
    expect(screen.getByRole('list', { name: 'Warnings' }).textContent).toContain('Phone number');
    expect(screen.getByRole('list', { name: 'Warnings' }).textContent).not.toContain('98765');
    const confirm = screen.getByRole('button', { name: 'Confirm and send' }) as HTMLButtonElement;
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('shows the notice sender label in the preview, as Sender or as edited', () => {
    const preview = (answers: Record<string, string> | undefined) => {
      const m = matter({ docTypeId: 'notice_tpa_106', docAnswers: answers });
      const map = buildMaskMapFromParties(m.parties);
      const request = buildDocRequest({ matter: m, matterId: 'd1', docType: 'notice_tpa_106',
        sectionId: 'notice_subject', instruction: null, requestId: 'r-1', passageText: () => null });
      const built = buildOutgoing('model', request as never, map);
      expect(built.ok).toBe(true);
      if (!built.ok) return;
      renderPreview(built.body.json);
      expect(screen.getAllByText(/The sender's label/).length).toBeGreaterThan(0);
    };
    preview(undefined);
    expect(screen.getAllByText(/Sender/).length).toBeGreaterThan(0);
    cleanup();
    preview({ sender_label: 'Landlord' });
    expect(screen.getAllByText(/Landlord/).length).toBeGreaterThan(0);
    cleanup();
  });

  it('shows the pre-filled provision of the injunction application unless the advocate cleared it', () => {
    const m = matter({ docTypeId: 'injunction_application' });
    const map = buildMaskMapFromParties(m.parties);
    const request = buildDocRequest({ matter: m, matterId: 'd1', docType: 'injunction_application',
      sectionId: 'brief_facts', instruction: null, requestId: 'r-1', passageText: () => null });
    const built = buildOutgoing('model', request as never, map);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    renderPreview(built.body.json);
    expect(screen.getAllByText(/Order XXXIX Rules 1 and 2 read with Section 151/).length).toBeGreaterThan(0);
    cleanup();
    const cleared = { ...m, docAnswers: { filed_under: '' } };
    const clearedRequest = buildDocRequest({ matter: cleared, matterId: 'd1', docType: 'injunction_application',
      sectionId: 'brief_facts', instruction: null, requestId: 'r-1', passageText: () => null });
    const clearedBuilt = buildOutgoing('model', clearedRequest as never, map);
    expect(clearedBuilt.ok).toBe(true);
    if (!clearedBuilt.ok) return;
    renderPreview(clearedBuilt.body.json);
    expect(screen.queryAllByText(/Order XXXIX Rules 1 and 2 read with Section 151/)).toHaveLength(0);
    cleanup();
  });

  it('the relay body carries the registered name only as its token, never in the clear', () => {
    const m = matter({ docAnswers: { deceased_party: 'Zorvan Quillfeather' } });
    const { built } = sentBody(m);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.body.json).not.toContain('Zorvan Quillfeather');
    expect(built.body.json).toContain('[[PARTY_1]]');
  });
});
