// The question under the Case number box: shown only on a new draft whose paper asks main_case, whose box is empty
// and whose answer holds a digit; today's result is preselected; the choice is stored in docAnswers and survives
// save and reopen; a changed answer puts the question back to today's result. Both languages. Invented data only.
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { DocAnswers } from '@arzi/core/docAnswers';
import { CaseDetails } from './CaseDetails';
import { renderHindi, englishLeft } from '../../i18n/testing';
import type { CaseDetails as CaseDetailsValue } from '@arzi/core/matter';

afterEach(cleanup);

const KEY = 'pending_case_print';
const WRIT = 'Writ Petition No. 77 of 2030';
const SENTENCE = 'The writ was filed on 3 May 2030 and is not yet numbered';
const DATE = '3 May 2030';
const HINDI = 'रिट याचिका संख्या ७७ सन् २०३०';

function Screen({ docType = 'interim_relief_application', old = false, mainCase, box = '', start = {} }:
{ docType?: string; old?: boolean; mainCase: string; box?: string; start?: DocAnswers }) {
  const paperLayout = old ? undefined : 2;
  const [details, setDetails] = useState<CaseDetailsValue>(box === '' ? {} : { caseNumber: box });
  const [answers, setAnswers] = useState<DocAnswers>(() => ({ main_case: mainCase, ...start }));
  // A save writes the draft out and a reopen reads it back: the screen is mounted afresh from the written copy.
  const [saved, setSaved] = useState<string | null>(null);
  const view = saved === null ? (
    <>
      <CaseDetails docType={docType} details={details} onChange={setDetails} paperLayout={paperLayout}
        docAnswers={answers} onDocAnswersChange={setAnswers} />
      <button type="button" onClick={() => { setSaved(JSON.stringify({ details, answers })); }}>Save draft</button>
    </>
  ) : (() => {
    const copy = JSON.parse(saved) as { details: CaseDetailsValue; answers: DocAnswers };
    return <CaseDetails docType={docType} details={copy.details} onChange={() => undefined} paperLayout={paperLayout}
      docAnswers={copy.answers} onDocAnswersChange={() => undefined} />;
  })();
  return view;
}

const question = () => screen.queryByRole('group', { name: /Print your answer about the pending case as the case number\?/ });

describe('the pending case print question on screen', () => {
  it('shows the answer and asks, with today\'s result preselected', () => {
    render(<Screen mainCase={WRIT} />);
    expect(question()).not.toBeNull();
    expect(screen.getByText(WRIT)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Yes, print it' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'No, leave it blank' })).not.toBeChecked();
    cleanup();
    render(<Screen mainCase={SENTENCE} />);
    expect(question()).not.toBeNull();
    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Yes, print it' })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: 'No, leave it blank' })).toBeChecked();
  });

  it('is not asked when the box holds a text, the answer has no digit, the paper does not ask main_case, or the draft is old', () => {
    render(<Screen mainCase={WRIT} box="W.P. 5 of 2031" />);
    expect(question()).toBeNull();
    cleanup();
    render(<Screen mainCase="not numbered yet" />);
    expect(question()).toBeNull();
    cleanup();
    render(<Screen mainCase={WRIT} docType="petition" />);
    expect(question()).toBeNull();
    cleanup();
    render(<Screen mainCase={WRIT} old />);
    expect(question()).toBeNull();
  });

  it('saves the choice and shows it unchanged after save and reopen; a changed answer preselects today again', () => {
    const onChange = vi.fn();
    function Live() {
      const [answers, setAnswers] = useState<DocAnswers>({ main_case: DATE });
      return (
        <>
          <CaseDetails docType="interim_relief_application" details={{}} onChange={onChange} paperLayout={2}
            docAnswers={answers} onDocAnswersChange={setAnswers} />
          <button type="button" onClick={() => { setAnswers({ ...answers, main_case: WRIT }); }}>Edit answer</button>
        </>
      );
    }
    const view = render(<Live />);
    fireEvent.click(screen.getByRole('radio', { name: 'No, leave it blank' }));
    expect(screen.getByRole('radio', { name: 'No, leave it blank' })).toBeChecked();
    view.unmount();
    const reopened = render(<Screen mainCase={DATE} start={{ [KEY]: `no:${DATE}` }} />);
    expect(reopened.getByRole('radio', { name: 'No, leave it blank' })).toBeChecked();
    reopened.unmount();
    const again = render(<Live />);
    fireEvent.click(screen.getByRole('radio', { name: 'No, leave it blank' }));
    expect(screen.getByRole('radio', { name: 'No, leave it blank' })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Edit answer' }));
    expect(screen.getByRole('radio', { name: 'Yes, print it' })).toBeChecked();
    again.unmount();
  });

  it('keeps the question off an old draft even when a choice is stored', () => {
    render(<Screen mainCase={WRIT} old start={{ [KEY]: `no:${WRIT}` }} />);
    expect(question()).toBeNull();
  });

  it('reads in Hindi, with the answer as typed and no English left', () => {
    const { container } = renderHindi(
      <CaseDetails docType="interim_relief_application" details={{}} onChange={vi.fn()} paperLayout={2}
        docAnswers={{ main_case: HINDI }} onDocAnswersChange={vi.fn()} />,
    );
    expect(screen.getByRole('group', { name: 'क्या लंबित मामले में दिया गया आपका उत्तर वाद संख्या के रूप में छापा जाए?' })).toBeInTheDocument();
    expect(screen.getByText(HINDI)).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'हाँ, यह छापें' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'नहीं, खाली छोड़ें' })).toBeInTheDocument();
    expect(englishLeft(container, [HINDI, 'Word'])).toEqual([]);
  });
});
