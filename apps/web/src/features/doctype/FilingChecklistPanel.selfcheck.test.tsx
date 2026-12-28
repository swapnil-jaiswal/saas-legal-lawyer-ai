// S2-6: the "Before filing" list of a document type, with the count of citations the advocate checked himself. The
// count is one quiet line that holds nothing back; a screen that does not hand it over reads exactly as before.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { filingChecklistFor } from '@arzi/core/filingChecklist';
import { UI_CATALOGUE } from '@arzi/core/i18n';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { FilingChecklistPanel } from './FilingChecklistPanel';

const w = (key: string, count: number): string => (s2CiteWords[key]?.en ?? key).replace('{count}', String(count));
const hi = (key: string, count: number): string => (s2CiteWords[key]?.hi ?? key).replace('{count}', String(count));
const items = filingChecklistFor('petition');

describe('FilingChecklistPanel with a count of self-checked citations', () => {
  it('reads exactly as before when no count is given', () => {
    const { container } = render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} />);
    expect(container.textContent ?? '').not.toContain('checked by you');
    expect(screen.queryByText(/citations checked by you/)).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(items.length);
  });

  it('counts the citations checked by you, not by the app, above the points', () => {
    render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} selfCheckedCount={3} />);
    const said = screen.getByText(w('s2cite.checklist.self_checked', 3));
    expect(said).toBeInTheDocument();
    // It is a reminder beside the list, not a point to tick: the boxes and the note are untouched.
    expect(screen.getAllByRole('checkbox')).toHaveLength(items.length);
    expect(screen.getByRole('note')).toHaveTextContent(UI_CATALOGUE['filing.not_checked']?.en ?? '');
    const first = screen.getAllByRole('checkbox')[0];
    expect(said.compareDocumentPosition(first as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the ticks the caller holds, whatever the count says', () => {
    const firstId = items[0]?.id ?? '';
    render(<FilingChecklistPanel docTypeId="petition" checked={[firstId]} onChange={() => undefined}
      selfCheckedCount={2} />);
    expect(screen.getByLabelText(UI_CATALOGUE[items[0]?.labelKey ?? '']?.en ?? '')).toBeChecked();
    expect(screen.getAllByRole('checkbox').filter((box) => (box as HTMLInputElement).checked)).toHaveLength(1);
  });

  it('says zero rather than staying silent about a count of nought', () => {
    render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} selfCheckedCount={0} />);
    expect(screen.getByText(w('s2cite.checklist.self_checked', 0))).toBeInTheDocument();
  });

  it('still says the count for a type this build does not know, and offers nothing to tick', () => {
    render(<FilingChecklistPanel docTypeId="a_type_from_a_later_build" checked={[]} onChange={() => undefined}
      selfCheckedCount={1} />);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByText(w('s2cite.checklist.self_checked_one', 1))).toBeInTheDocument();
  });

  it('reads in Hindi with the count in it and no English left', () => {
    const { container } = renderHindi(<FilingChecklistPanel docTypeId="petition" checked={[]}
      onChange={() => undefined} selfCheckedCount={4} />);
    expect(screen.getByText(hi('s2cite.checklist.self_checked', 4))).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });

  it('sets no fixed width on the line, so a 375 px screen never scrolls sideways', () => {
    render(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} selfCheckedCount={2} />);
    const said = screen.getByText(w('s2cite.checklist.self_checked', 2));
    expect(said.style.width).toBe('');
    expect(said.style.maxWidth).toBe('100%');
    expect(said.style.overflowWrap).toBe('anywhere');
  });
});
