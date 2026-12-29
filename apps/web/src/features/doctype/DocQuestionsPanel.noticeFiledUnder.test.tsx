// The Filed under box of a notice starts with the section it is issued under. It can be edited, the typed words
// stay, a cleared box stays empty, and an old draft's stored answer is shown as it was saved.
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { definitionFor } from '@arzi/core/buildDocument';
import { DocQuestionsPanel } from './DocQuestionsPanel';

const noticeNi = definitionFor('notice_ni_138')!;
const noticeTpa = definitionFor('notice_tpa_106')!;
const LABEL = 'Filed under (section, order or rule, and the Act)';

const Harness = ({ definition, initial }: {
  definition: typeof noticeNi; initial?: Record<string, string | boolean>;
}) => {
  const [answers, setAnswers] = useState<Record<string, string | boolean>>(initial ?? {});
  return <DocQuestionsPanel definition={definition} answers={answers}
    onChange={(key, value) => setAnswers((old) => {
      const next = { ...old };
      if (value === undefined) delete next[key];
      else next[key] = value;
      return next;
    })} />;
};

describe('the notice Filed under box', () => {
  it('shows a saved section 138 on a new cheque notice and saves an edit', () => {
    const onChange = vi.fn();
    render(<DocQuestionsPanel definition={noticeNi}
      answers={{ filed_under: 'Section 138 of the Negotiable Instruments Act, 1881' }} onChange={onChange} />);
    const box = screen.getByLabelText(LABEL);
    expect(box).toHaveValue('Section 138 of the Negotiable Instruments Act, 1881');
    fireEvent.change(box, { target: { value: 'Invented section of the Invented Act' } });
    expect(onChange).toHaveBeenCalledWith('filed_under', 'Invented section of the Invented Act');
  });

  it('leaves an old notice draft with no stored answer empty, as its blank paper and block say', () => {
    render(<DocQuestionsPanel definition={noticeNi} answers={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText(LABEL)).toHaveValue('');
  });

  it('does not show the default over a legacy interview answer the box has not stored', () => {
    render(<DocQuestionsPanel definition={noticeNi} answers={{}} onChange={vi.fn()} />);
    expect(screen.getByLabelText(LABEL)).not.toHaveValue('Section 138 of the Negotiable Instruments Act, 1881');
    expect(screen.getByLabelText(LABEL)).toHaveValue('');
  });

  it('pre-fills section 106 on a property notice and keeps the typed words', () => {
    render(<Harness definition={noticeTpa} initial={{ filed_under: 'Section 106 of the Transfer of Property Act, 1882' }} />);
    const box = screen.getByLabelText(LABEL);
    expect(box).toHaveValue('Section 106 of the Transfer of Property Act, 1882');
    fireEvent.change(box, { target: { value: 'Invented typed provision' } });
    expect(screen.getByLabelText(LABEL)).toHaveValue('Invented typed provision');
  });

  it('keeps a stored answer of an old draft and a cleared box empty, never putting the default back', () => {
    const { unmount } = render(<DocQuestionsPanel definition={noticeNi}
      answers={{ filed_under: 'Invented saved provision' }} onChange={vi.fn()} />);
    expect(screen.getByLabelText(LABEL)).toHaveValue('Invented saved provision');
    unmount();
    render(<DocQuestionsPanel definition={noticeNi} answers={{ filed_under: '' }} onChange={vi.fn()} />);
    expect(screen.getByLabelText(LABEL)).toHaveValue('');
  });
});
