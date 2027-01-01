// The case-details form on the Entry tab: heading "Case details", one labelled text box per detail, a short hint
// bound to each box, nothing prefilled and nothing suggested as a court fact. Every change leaves through onChange.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { renderHindi } from '../../i18n/testing';
import { CaseDetails } from './CaseDetails';
import type { CaseDetails as CaseDetailsValue, InterviewAnswer } from '@arzi/core/matter';

const setup = (details: CaseDetailsValue = {}) => {
  const onChange = vi.fn<(details: CaseDetailsValue) => void>();
  const view = render(<CaseDetails details={details} onChange={onChange} />);
  return { onChange, view, last: (): CaseDetailsValue => onChange.mock.calls.at(-1)![0] };
};

const LABELS: readonly string[] = ['Court', 'Bench', 'Case number', 'Stay application number', 'Advocate name',
  'Advocate enrolment', 'Counsel for', 'Deponent', 'Place', 'Date'];

describe('CaseDetails', () => {
  it('shows a labelled, empty box for every detail a court file needs', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Case details' })).toBeInTheDocument();
    for (const label of LABELS) {
      const box = screen.getByRole('textbox', { name: label });
      expect(box).toHaveValue('');
    }
    expect(screen.getAllByRole('textbox')).toHaveLength(LABELS.length);
  });

  it('binds a short hint to every box', () => {
    setup();
    for (const label of LABELS) {
      const box = screen.getByRole('textbox', { name: label });
      const described = box.getAttribute('aria-describedby');
      expect(described, label).not.toBeNull();
      const hint = document.getElementById(described!);
      expect(hint, label).not.toBeNull();
      expect(hint!.textContent!.trim().length, label).toBeGreaterThan(10);
      expect(hint!.textContent!.trim().length, label).toBeLessThan(90);
    }
  });

  it('prefills nothing and suggests no court, bench or date as a value', () => {
    setup();
    for (const box of screen.getAllByRole('textbox')) {
      expect(box).toHaveValue('');
      expect(box.getAttribute('placeholder')).toBeNull();
      expect(box).not.toHaveAttribute('list');
    }
    // No datalist or option anywhere: nothing offers a court fact to pick.
    expect(document.querySelectorAll('datalist, option')).toHaveLength(0);
  });

  // Design stage 6, item 14: a value already given is a read-only line "Label: value" with Change, not a box.
  it('keeps the values it was given, and only those', () => {
    setup({ court: 'Made-up Court Line', place: 'Invented Town' });
    expect(screen.getByText('Court: Made-up Court Line')).toBeInTheDocument();
    expect(screen.getByText('Place: Invented Town')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Court' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Place' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Change' })).toHaveLength(2);
    expect(screen.getByRole('textbox', { name: 'Bench' })).toHaveValue('');
  });

  it('sends the whole object back when one field is typed into', () => {
    const { last } = setup({ court: 'Made-up Court Line' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Advocate name' }), { target: { value: 'Zq Invented Advocate' } });
    expect(last()).toEqual({ court: 'Made-up Court Line', advocateName: 'Zq Invented Advocate' });
  });

  it('sends an empty string back when a field is cleared, so the file prints a line to fill in', async () => {
    const { last } = setup({ court: 'Made-up Court Line', advocateName: 'Zq Invented Advocate' });
    const line = screen.getByText('Advocate name: Zq Invented Advocate').closest('div') as HTMLElement;
    await userEvent.click(within(line).getByRole('button', { name: 'Change' }));
    const box = screen.getByRole('textbox', { name: 'Advocate name' });
    expect(box).toHaveValue('Zq Invented Advocate');
    fireEvent.change(box, { target: { value: '' } });
    expect(last()).toEqual({ court: 'Made-up Court Line', advocateName: '' });
  });
});

// Design stage 6, item 14: filled details as read-only lines with Change, empty fields under the two headings.
describe('CaseDetails stage 6: read-only lines, Change and the two headings', () => {
  it('shows a filled detail as "Label: value" and not as a box', () => {
    setup({ court: 'Made-up Court Line', bench: 'Invented Bench' });
    expect(screen.getByText('Court: Made-up Court Line')).toBeInTheDocument();
    expect(screen.getByText('Bench: Invented Bench')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Court' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('textbox').map((box) => box.getAttribute('aria-describedby'))).toHaveLength(8);
  });

  it('turns one line back into its field on Change and puts the focus in it', async () => {
    setup({ court: 'Made-up Court Line', bench: 'Invented Bench' });
    const line = screen.getByText('Court: Made-up Court Line').closest('div') as HTMLElement;
    await userEvent.click(within(line).getByRole('button', { name: 'Change' }));
    const box = screen.getByRole('textbox', { name: 'Court' });
    expect(box).toHaveValue('Made-up Court Line');
    expect(box).toHaveFocus();
    // Only the one line opened: the other filled detail is still a line.
    expect(screen.getByText('Bench: Invented Bench')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Bench' })).not.toBeInTheDocument();
  });

  it('sends the whole object back with the new value when the opened field is typed into', async () => {
    const { last } = setup({ court: 'Made-up Court Line', place: 'Invented Town' });
    const line = screen.getByText('Court: Made-up Court Line').closest('div') as HTMLElement;
    await userEvent.click(within(line).getByRole('button', { name: 'Change' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Court' }), { target: { value: 'Other Made-up Court' } });
    expect(last()).toEqual({ court: 'Other Made-up Court', place: 'Invented Town' });
  });

  it('returns to a line when the opened field loses focus with a value, never dropping the value', async () => {
    const Harness = () => {
      const [details, setDetails] = useState<CaseDetailsValue>({ court: 'Made-up Court Line' });
      return (
        <div>
          <CaseDetails details={details} onChange={setDetails} />
          <button type="button">Elsewhere</button>
        </div>
      );
    };
    render(<Harness />);
    const line = screen.getByText('Court: Made-up Court Line').closest('div') as HTMLElement;
    await userEvent.click(within(line).getByRole('button', { name: 'Change' }));
    const box = screen.getByRole('textbox', { name: 'Court' });
    await userEvent.clear(box);
    await userEvent.type(box, 'Changed Made-up Court');
    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
    expect(screen.getByText('Court: Changed Made-up Court')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Court' })).not.toBeInTheDocument();
  });

  it('keeps the opened field in place while another control is pressed, and closes it after the release', async () => {
    setup({ court: 'Made-up Court Line' });
    const line = screen.getByText('Court: Made-up Court Line').closest('div') as HTMLElement;
    await userEvent.click(within(line).getByRole('button', { name: 'Change' }));
    const box = screen.getByRole('textbox', { name: 'Court' });
    // A press elsewhere blurs the field before the pointer is released: the field must still hold its height so the
    // pressed control does not slide out from under the pointer before its click.
    fireEvent.pointerDown(document.body);
    box.blur();
    expect(screen.getByRole('textbox', { name: 'Court' })).toBeInTheDocument();
    fireEvent.pointerUp(document.body);
    expect(screen.getByText('Court: Made-up Court Line')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Court' })).not.toBeInTheDocument();
  });

  it('puts the blank fields under "Needed for the file" and "Will appear blank in Word", each once', () => {
    setup();
    const needed = screen.getByRole('group', { name: 'Needed for the file' });
    const later = screen.getByRole('group', { name: 'Will appear blank in Word' });
    expect(within(needed).getByRole('heading', { name: 'Needed for the file' })).toBeInTheDocument();
    expect(within(later).getByRole('heading', { name: 'Will appear blank in Word' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Can be filled by hand later' })).not.toBeInTheDocument();
    for (const label of ['Court', 'Bench', 'Advocate name']) {
      expect(within(needed).getByRole('textbox', { name: label }), label).toBeInTheDocument();
    }
    for (const label of ['Case number', 'Stay application number', 'Advocate enrolment', 'Counsel for', 'Deponent', 'Place', 'Date']) {
      expect(within(later).getByRole('textbox', { name: label }), label).toBeInTheDocument();
    }
    expect(within(needed).getAllByRole('textbox')).toHaveLength(3);
    expect(within(later).getAllByRole('textbox')).toHaveLength(7);
  });

  it('says which boxes a notice does not print, and keeps them', () => {
    render(<CaseDetails details={{}} onChange={() => undefined} docType="notice_tpa_106" />);
    const boxes = (name: string): string[] => within(screen.getByRole('group', { name })).getAllByRole('textbox')
      .map((box) => document.querySelector(`label[for="${box.id}"]`)?.textContent ?? '');
    expect(boxes('This paper does not print these')).toEqual(['Court', 'Bench', 'Case number', 'Deponent']);
    expect(boxes('Needed for the file')).toEqual(['Advocate name']);
  });

  it.each(['notice_tpa_106', 'notice_ni_138'] as const)('does not ask for the signature date on a new notice (%s)', (docType) => {
    render(<CaseDetails details={{ date: '2026-11-10' }} onChange={vi.fn()} docType={docType} paperLayout={2} />);
    expect(screen.queryByRole('textbox', { name: 'Date' })).not.toBeInTheDocument();
    expect(screen.queryByText('Date: 2026-11-10')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change' })).not.toBeInTheDocument();
  });

  it.each(['notice_tpa_106', 'notice_ni_138'] as const)('shows the Date box on an old notice (%s)', (docType) => {
    render(<CaseDetails details={{}} onChange={vi.fn()} docType={docType} paperLayout={1} />);
    expect(screen.getByRole('textbox', { name: 'Date' })).toBeInTheDocument();
  });

  it('keeps an empty field under its heading while it is typed into and shows a filled one as a line after it', async () => {
    const Harness = () => {
      const [details, setDetails] = useState<CaseDetailsValue>({});
      return <CaseDetails details={details} onChange={setDetails} />;
    };
    render(<Harness />);
    const needed = screen.getByRole('group', { name: 'Needed for the file' });
    const box = within(needed).getByRole('textbox', { name: 'Court' });
    fireEvent.change(box, { target: { value: 'Made-up Court Line' } });
    const kept = screen.getByRole('textbox', { name: 'Court' });
    expect(kept).toHaveValue('Made-up Court Line');
    kept.focus();
    await userEvent.tab();
    expect(screen.getByText('Court: Made-up Court Line')).toBeInTheDocument();
  });

  it('closes the opened field back to its line on Escape, keeping the value', async () => {
    setup({ court: 'Made-up Court Line' });
    const line = screen.getByText('Court: Made-up Court Line').closest('div') as HTMLElement;
    await userEvent.click(within(line).getByRole('button', { name: 'Change' }));
    const box = screen.getByRole('textbox', { name: 'Court' });
    box.focus();
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.getByText('Court: Made-up Court Line')).toBeInTheDocument();
  });
});

// FM4: the stay application's own number and the advocate's own answer on an earlier petition.
describe('CaseDetails: the stay application number and the earlier petition', () => {
  const CHOSEN = ['Not answered yet', 'No earlier petition was filed', 'An earlier petition was filed'] as const;

  it('gives the stay application number its own text box, empty until typed into', () => {
    const { last } = setup({ court: 'Made-up Court Line' });
    const box = screen.getByRole('textbox', { name: 'Stay application number' });
    expect(box).toHaveValue('');
    fireEvent.change(box, { target: { value: 'Zq Stay App 3' } });
    expect(last()).toEqual({ court: 'Made-up Court Line', applicationNumber: 'Zq Stay App 3' });
  });

  it('offers three answers on an earlier petition and starts at "Not answered yet"', () => {
    setup();
    expect(screen.getByRole('group', { name: 'Earlier petition on this cause' })).toBeInTheDocument();
    for (const label of CHOSEN) expect(screen.getByRole('radio', { name: label })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Not answered yet' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'No earlier petition was filed' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'An earlier petition was filed' })).not.toBeChecked();
  });

  it('stores the exact value of the answer chosen', () => {
    const { last } = setup({ court: 'Made-up Court Line' });
    fireEvent.click(screen.getByRole('radio', { name: 'No earlier petition was filed' }));
    expect(last()).toEqual({ court: 'Made-up Court Line', earlierPetition: 'none_filed' });
    fireEvent.click(screen.getByRole('radio', { name: 'An earlier petition was filed' }));
    expect(last()).toEqual({ court: 'Made-up Court Line', earlierPetition: 'filed' });
  });

  it('removes the answer when "Not answered yet" is chosen again', () => {
    const { last } = setup({ court: 'Made-up Court Line', earlierPetition: 'filed' });
    expect(screen.getByRole('radio', { name: 'An earlier petition was filed' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Not answered yet' }));
    expect(last()).toEqual({ court: 'Made-up Court Line' });
    expect(Object.keys(last())).not.toContain('earlierPetition');
  });

  it('pre-fills the earlier petition answer from the written interview answer', () => {
    render(<CaseDetails details={{}} onChange={() => undefined} paperLayout={2} interview={[{ key: 'earlier_proceedings',
      answer: 'No', notApplicable: false,
      answeredAt: '2026-01-05T09:00:00.000Z' }]} />);
    expect(screen.getByRole('radio', { name: 'No earlier petition was filed' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Not answered yet' })).not.toBeChecked();
  });

  it('leaves the earlier petition unanswered when the written answer is a sentence, which settles no declaration', () => {
    render(<CaseDetails details={{}} onChange={() => undefined} paperLayout={2} interview={[{ key: 'earlier_proceedings',
      answer: 'The order has not been challenged in any earlier proceeding.', notApplicable: false,
      answeredAt: '2026-01-05T09:00:00.000Z' }]} />);
    expect(screen.getByRole('radio', { name: 'No earlier petition was filed' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'Not answered yet' })).toBeChecked();
  });

  it('keeps "Not answered yet" checked after it is chosen over a written no answer', () => {
    const INTERVIEW = [{ key: 'earlier_proceedings' as const,
      answer: 'No', notApplicable: false,
      answeredAt: '2026-01-05T09:00:00.000Z' }];
    let latest: CaseDetailsValue = {};
    const Harness = () => {
      const [details, setDetails] = useState<CaseDetailsValue>({});
      return <CaseDetails details={details} onChange={(next) => { latest = next; setDetails(next); }} paperLayout={2} interview={INTERVIEW} />;
    };
    render(<Harness />);
    expect(screen.getByRole('radio', { name: 'No earlier petition was filed' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Not answered yet' }));
    expect(screen.getByRole('radio', { name: 'Not answered yet' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'No earlier petition was filed' })).not.toBeChecked();
    expect(Object.keys(latest)).not.toContain('earlierPetition');
  });

  it('keeps "Not answered yet" checked after it is chosen over a stored filed answer with a written no answer', () => {
    const INTERVIEW = [{ key: 'earlier_proceedings' as const,
      answer: 'The order has not been challenged in any earlier proceeding.', notApplicable: false,
      answeredAt: '2026-01-05T09:00:00.000Z' }];
    let latest: CaseDetailsValue = {};
    const Harness = () => {
      const [details, setDetails] = useState<CaseDetailsValue>({ earlierPetition: 'filed' });
      return <CaseDetails details={details} onChange={(next) => { latest = next; setDetails(next); }} interview={INTERVIEW} />;
    };
    render(<Harness />);
    expect(screen.getByRole('radio', { name: 'An earlier petition was filed' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Not answered yet' }));
    expect(screen.getByRole('radio', { name: 'Not answered yet' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'No earlier petition was filed' })).not.toBeChecked();
    expect(Object.keys(latest)).not.toContain('earlierPetition');
  });

  it('does not show the earlier petition question on a paper that is not a writ petition or its stay application', () => {
    render(<CaseDetails docType="notice" details={{}} onChange={() => undefined}
      interview={[{ key: 'earlier_proceedings',
        answer: 'The order has not been challenged in any earlier proceeding.', notApplicable: false,
        answeredAt: '2026-01-05T09:00:00.000Z' }]} />);
    expect(screen.queryByRole('group', { name: 'Earlier petition on this cause' })).not.toBeInTheDocument();
  });

  it('shows no answer for a stored value that is neither of the two answers', () => {
    setup({ earlierPetition: 'Zq Something Else' });
    expect(screen.getByRole('radio', { name: 'No earlier petition was filed' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'An earlier petition was filed' })).not.toBeChecked();
    // Only the two exact values are an answer, so nothing else stands as one.
    expect(screen.getByRole('radio', { name: 'Not answered yet' })).toBeChecked();
  });

  it('fills the radio from a written no answer on a new draft only', () => {
    const interview: InterviewAnswer[] =
      [{ key: 'earlier_proceedings', answer: 'No', notApplicable: false, answeredAt: '2026-01-01T00:00:00.000Z' as InterviewAnswer['answeredAt'] }];
    const { unmount } = render(<CaseDetails details={{}} onChange={vi.fn()} paperLayout={2} interview={interview} />);
    expect(screen.getByRole('radio', { name: 'No earlier petition was filed' })).toBeChecked();
    unmount();
    render(<CaseDetails details={{}} onChange={vi.fn()} interview={interview} />);
    expect(screen.getByRole('radio', { name: 'Not answered yet' })).toBeChecked();
  });

  it('binds one short hint to every answer', () => {
    setup();
    for (const label of CHOSEN) {
      const described = screen.getByRole('radio', { name: label }).getAttribute('aria-describedby');
      expect(described, label).not.toBeNull();
      const hint = document.getElementById(described!);
      expect(hint, label).not.toBeNull();
      expect(hint!.textContent!.trim().length, label).toBeGreaterThan(10);
      expect(hint!.textContent!.trim().length, label).toBeLessThan(90);
    }
  });
});


// The temporary injunction application takes its court and suit number from the document type's own questions, so
// its details form does not ask for Court, Bench or Case number. A value already stored stays visible and editable.
describe('CaseDetails: case details by document type', () => {
  const setupFor = (docType: string, details: CaseDetailsValue = {}) => {
    const onChange = vi.fn<(details: CaseDetailsValue) => void>();
    render(<CaseDetails docType={docType} details={details} onChange={onChange} />);
    return { onChange };
  };

  it('hides Court, Bench and Case number for the injunction application and keeps the needed fields', () => {
    setupFor('injunction_application');
    for (const label of ['Court', 'Bench', 'Case number']) {
      expect(screen.queryByRole('textbox', { name: label }), label).not.toBeInTheDocument();
      expect(screen.queryByText(`${label}:`, { exact: false }), label).not.toBeInTheDocument();
    }
    const needed = screen.getByRole('group', { name: 'Needed for the file' });
    const later = screen.getByRole('group', { name: 'Will appear blank in Word' });
    expect(within(needed).getByRole('textbox', { name: 'Advocate name' })).toBeInTheDocument();
    expect(within(needed).getAllByRole('textbox')).toHaveLength(1);
    for (const label of ['Advocate enrolment', 'Counsel for', 'Deponent', 'Place', 'Date']) {
      expect(within(later).getByRole('textbox', { name: label }), label).toBeInTheDocument();
    }
    // The stay application's number belongs to a writ petition's file alone.
    expect(within(later).getAllByRole('textbox')).toHaveLength(5);
  });

  it('keeps a stored Court, Bench or Case number visible and editable under the optional part', async () => {
    const { onChange } = setupFor('injunction_application', { bench: 'Invented Bench', place: 'Invented Town' });
    expect(screen.getByText('Bench: Invented Bench')).toBeInTheDocument();
    const line = screen.getByText('Bench: Invented Bench').closest('div') as HTMLElement;
    await userEvent.click(within(line).getByRole('button', { name: 'Change' }));
    const box = screen.getByRole('textbox', { name: 'Bench' });
    expect(box).toHaveValue('Invented Bench');
    fireEvent.change(box, { target: { value: 'Other Invented Bench' } });
    expect(onChange.mock.calls.at(-1)![0]).toEqual({ bench: 'Other Invented Bench', place: 'Invented Town' });
    // The stored field is optional, never under "Needed for the file".
    expect(screen.queryByRole('textbox', { name: 'Court' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Case number' })).not.toBeInTheDocument();
  });

  it('keeps every field for a petition in the same draft as a stay, and drops the bench of a district court paper', () => {
    for (const docType of ['petition', 'stay']) {
      const view = render(<CaseDetails docType={docType} details={{}} onChange={vi.fn()} />);
      for (const label of ['Court', 'Bench', 'Case number']) {
        expect(screen.getByRole('textbox', { name: label }), `${docType} ${label}`).toBeInTheDocument();
      }
      view.unmount();
    }
    // gf40: a district court has no bench, so its new-draft paper asks no bench; the evidence affidavit asks its own
    // court and suit number as the injunction application does, so none of the three case details is asked for it.
    const replication = render(<CaseDetails docType="replication" details={{}} onChange={vi.fn()} paperLayout={2} />);
    expect(screen.getByRole('textbox', { name: 'Court' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Case number' })).toBeInTheDocument();
    // The bench of a district court paper is not needed and kept apart under the words that say it does not print.
    expect(within(screen.getByRole('group', { name: 'Needed for the file' }))
      .queryByRole('textbox', { name: 'Bench' })).not.toBeInTheDocument();
    replication.unmount();
    const evidence = render(<CaseDetails docType="evidence_affidavit" details={{}} onChange={vi.fn()} />);
    for (const label of ['Court', 'Bench', 'Case number']) {
      expect(screen.queryByRole('textbox', { name: label }), label).not.toBeInTheDocument();
    }
    evidence.unmount();
  });
});

// Finding 4 (review 2): clearing a stored optional cause-title detail while it is open for change must not remove
// the box under the keyboard; the advocate can type a replacement at once.
describe('CaseDetails: an open optional field survives being cleared', () => {
  const CASES: readonly (readonly [keyof CaseDetailsValue, string, string])[] = [
    ['court', 'Court', 'Invented Court of Qorvath'],
    ['bench', 'Bench', 'Invented Bench at Qorvath'],
    ['caseNumber', 'Case number', 'Invented Suit No. 17 of 2031'],
  ];
  for (const [field, label, value] of CASES) {
    it(`keeps the ${label} box while it is cleared and typed into again`, async () => {
      const Harness = () => {
        const [details, setDetails] = useState<CaseDetailsValue>({ [field]: value });
        return <CaseDetails docType="injunction_application" details={details} onChange={setDetails} />;
      };
      render(<Harness />);
      const line = screen.getByText(`${label}: ${value}`).closest('div') as HTMLElement;
      await userEvent.click(within(line).getByRole('button', { name: 'Change' }));
      const box = screen.getByRole('textbox', { name: label }) as HTMLInputElement;
      box.focus();
      fireEvent.change(box, { target: { value: '' } });
      expect(screen.getByRole('textbox', { name: label })).toBe(box);
      expect(document.activeElement).toBe(box);
      fireEvent.change(box, { target: { value: 'Invented Replacement Court' } });
      expect(screen.getByRole('textbox', { name: label })).toBe(box);
      expect(box).toHaveValue('Invented Replacement Court');
    });
  }
});

// The gate reads a detail holding only an unclear mark as blank on every draft; the form shows the box for that blank
// on an old draft too, so the Fix that names the detail lands on a box that is there.
describe('CaseDetails: an old draft holding only an unclear mark shows its box', () => {
  const CASES: readonly (readonly [keyof CaseDetailsValue, string, string])[] = [
    ['court', 'Court', 'न्यायालय'],
    ['bench', 'Bench', 'न्यायपीठ'],
    ['caseNumber', 'Case number', 'वाद संख्या'],
    ['advocateName', 'Advocate name', 'अधिवक्ता का नाम'],
    ['advocateEnrolment', 'Advocate enrolment', 'अधिवक्ता का नामांकन'],
    ['counselFor', 'Counsel for', 'किसकी ओर से'],
    ['deponent', 'Deponent', 'शपथकर्ता'],
    ['place', 'Place', 'स्थान'],
    ['date', 'Date', 'दिनांक'],
  ];
  it.each(CASES)('%s: shows its box in English and Hindi', (field, en, hi) => {
    const details = { [field]: '\u200B' } as CaseDetailsValue;
    for (const lang of ['en', 'hi'] as const) {
      const label = lang === 'en' ? en : hi;
      const view = lang === 'en'
        ? render(<CaseDetails docType="petition" paperLayout={1} details={details} onChange={vi.fn()} />)
        : renderHindi(<CaseDetails docType="petition" paperLayout={1} details={details} onChange={vi.fn()} />);
      expect(screen.getByRole('textbox', { name: label }), `${field} ${lang}`).toBeInTheDocument();
      expect(screen.queryByText(`${label}: \u200B`), `${field} ${lang} line`).not.toBeInTheDocument();
      view.unmount();
    }
  });
});

// A typed bench the paper does not print stands under the heading that says so, never under the values printed on the
// file; an old first appeal still prints its bench line, so its bench is a needed detail.
describe('CaseDetails: a filled detail the paper does not print', () => {
  it('shows a filled bench of a new first appeal under the group that says the paper does not print it', () => {
    render(<CaseDetails docType="first_appeal" paperLayout={2}
      details={{ bench: 'Invented Bench at Qorvath' }} onChange={() => undefined} />);
    const unprinted = screen.getByRole('group', { name: 'This paper does not print these' });
    expect(within(unprinted).getByText('Bench: Invented Bench at Qorvath')).toBeInTheDocument();
    expect(within(unprinted).getByRole('button', { name: 'Change' })).toBeInTheDocument();
  });

  it('keeps a blank bench of an old first appeal under the needed group, not the unprinted group', () => {
    render(<CaseDetails docType="first_appeal" paperLayout={1} details={{}} onChange={() => undefined} />);
    const needed = screen.getByRole('group', { name: 'Needed for the file' });
    expect(within(needed).getByRole('textbox', { name: 'Bench' })).toBeInTheDocument();
    const unprinted = screen.getByRole('group', { name: 'This paper does not print these' });
    expect(within(unprinted).queryByRole('textbox', { name: 'Bench' })).not.toBeInTheDocument();
  });
});
