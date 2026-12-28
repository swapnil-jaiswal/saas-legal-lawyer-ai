// Lines that carry a count, read with exactly one: one citation, one paper, one word.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { renderHindi } from '../../i18n/testing';
import { FilingChecklistPanel } from './FilingChecklistPanel';
import { JoinCase } from '../caseRegister/JoinCase';

afterEach(cleanup);

describe('a count of one', () => {
  it('counts one self-checked citation in the singular', () => {
    renderHindi(<FilingChecklistPanel docTypeId="petition" checked={[]} onChange={() => undefined} selfCheckedCount={1} />);
    expect(screen.getByText('1 हवाला आपने जाँचा, ऐप ने नहीं')).toBeInTheDocument();
  });

  it('joins a case that has one paper in the singular', () => {
    renderHindi(<JoinCase t={(key, params) => translate('hi', key, params)} paperTitle="Invented stay" cases={[{ id: 'c1', name: 'Invented case', papers: 1 }]}
      onJoin={vi.fn()} onStart={vi.fn()} onCancel={vi.fn()} />);
    fireEvent.click(screen.getByRole('radio'));
    expect(screen.getByRole('button', { name: "'Invented stay' को मुकदमे 'Invented case' में जोड़ें, जिसमें 1 मसौदा है" }))
      .toBeInTheDocument();
  });

  // Where one sentence carries two counts, or the screen passes only a number, the Hindi puts the number after a colon.
  it.each([
    ['compare.counts', { added: 1, removed: 1 }, 'जोड़े गए शब्द: 1, हटाए गए शब्द: 1'],
    ['case_register.delete_confirm', { case: 'Invented case', entries: 1, papers: 1 },
      "'Invented case' का रजिस्टर मिटाएँ (प्रविष्टियाँ: 1) और सभी डिवाइसों पर मसौदे अलग करें (मसौदे: 1)? मसौदे बने रहेंगे।"],
    ['case_register.restored', { count: 1 }, 'बैकअप से वापस लाए गए रजिस्टर: 1'],
  ] as const)('%s reads with one', (key, params, said) => {
    expect(translate('hi', key, params)).toBe(said);
  });
});
