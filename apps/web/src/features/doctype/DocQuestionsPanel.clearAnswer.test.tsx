// A yes/no answer can be taken back to "not answered" with a quiet Clear answer button that shows only beside an
// answered yes/no question. The cleared state is exactly an untouched question's: no key in the stored record. It goes
// through the same answer path, so the sections drafted with it are marked out of date and get the mark back when the
// answer is put back. Invented data only.
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { docAnswerOf } from '@arzi/core/docAnswers';
import { requiredQuestionGaps } from '@arzi/core/exportGate';
import { emptyMatter, parseMatterBody } from '@arzi/core/matterOps';
import { translate } from '@arzi/core/i18n';
import type { DocTypeDefinition } from '@arzi/core/doctype';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';
import { NOW } from '../../app/appFakes';
import { markForAnswers } from '../../app/answerMarks';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft } from '../../i18n/testing';
import { DocQuestionsPanel } from './DocQuestionsPanel';

const substitution = definitionFor('substitution_application')!;
const notice = definitionFor('notice_tpa_106')!;
const KEY = 'setting_aside_abatement';
const QUESTION = 'Is setting aside of abatement also sought?';
const hi = (key: string) => translate('hi', key);
const clearLabel = (question: string) => `${translate('en', 'doctype.answer.clear')}: ${question}`;

// The workspace's own handling: an undefined value removes the key, as an untouched question has none.
const PanelHarness = ({ definition, initial, onAnswers }: {
  definition: DocTypeDefinition;
  initial: Record<string, string | boolean>;
  onAnswers(answers: Record<string, string | boolean>): void;
}) => {
  const [answers, setAnswers] = useState(initial);
  return (
    <DocQuestionsPanel definition={definition} answers={answers}
      onChange={(key, value) => {
        const next = { ...answers };
        if (value === undefined) delete next[key];
        else next[key] = value;
        setAnswers(next);
        onAnswers(next);
      }}
    />
  );
};

const section = (sectionId: SectionId, model: string | null = 'invented-model'): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model, promptVersion: null,
    paragraphs: [{ id: `p-${sectionId}`, text: 'An invented paragraph.', factIds: [], basis: 'records' }] }],
});
const DRAFTED = { facts: section('facts'), grounds: section('grounds', null), stay_application: section('stay_application') };
const statuses = (m: MatterBodyV1) => Object.fromEntries(Object.entries(m.sections).map(([k, s]) => [k, s!.status]));
const stored = (answers: Record<string, string | boolean> | undefined) => {
  const body = { ...emptyMatter(), docTypeId: 'substitution_application', ...(answers === undefined ? {} : { docAnswers: answers }) };
  const parsed = parseMatterBody(JSON.parse(JSON.stringify(body)) as Record<string, unknown>);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) throw new Error('unreadable matter');
  return parsed.matter;
};

describe('clearing a yes/no answer', () => {
  it('shows Clear answer only beside an answered yes/no question and names the question', () => {
    render(<DocQuestionsPanel definition={substitution} answers={{ [KEY]: true }} onChange={vi.fn()} />);
    const button = screen.getByRole('button', { name: clearLabel(QUESTION) });
    expect(button).toHaveTextContent(translate('en', 'doctype.answer.clear'));
    expect(button).toHaveAttribute('type', 'button');
    cleanup();

    render(<DocQuestionsPanel definition={substitution} answers={{ [KEY]: false }} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: clearLabel(QUESTION) })).toBeInTheDocument();
    cleanup();

    render(<DocQuestionsPanel definition={substitution} answers={{}} onChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Clear answer/ })).toBeNull();
    cleanup();

    // An answered text question has no Clear answer button either.
    render(<DocQuestionsPanel definition={notice} answers={{ sender_label: 'Invented label', notice_mode: 'Invented by post' }} onChange={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /Clear answer/ })).toBeNull();
  });

  it('asks the answer path to take the key away and puts the focus on the first choice', () => {
    const onChange = vi.fn();
    render(<DocQuestionsPanel definition={substitution} answers={{ [KEY]: true }} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: clearLabel(QUESTION) }));
    expect(onChange).toHaveBeenCalledWith(KEY, undefined);
    expect(screen.getAllByRole('radio', { name: 'Yes' })[0]).toHaveFocus();
  });

  it('stores a cleared answer exactly as an untouched question is stored', () => {
    let latest: Record<string, string | boolean> = { [KEY]: true };
    render(<PanelHarness definition={substitution} initial={{ [KEY]: true }} onAnswers={(next) => { latest = next; }} />);
    fireEvent.click(screen.getByRole('button', { name: clearLabel(QUESTION) }));
    expect(latest).toEqual({});
    expect(Object.hasOwn(latest, KEY)).toBe(false);
    expect(stored(latest).docAnswers).toEqual(stored(undefined).docAnswers);
    expect(stored(latest).docAnswers).toBeUndefined();
    expect(docAnswerOf(stored(latest).docAnswers, KEY)).toBe(docAnswerOf(stored(undefined).docAnswers, KEY));
    expect(docAnswerOf(stored(latest).docAnswers, KEY)).toBeUndefined();
  });

  it('counts a required yes/no question as missing again once cleared', () => {
    const requiredDef: DocTypeDefinition = {
      ...substitution,
      questions: substitution.questions.map((q) => (q.key === KEY ? { ...q, required: true } : q)),
    };
    const matter = (docAnswers: Record<string, string | boolean>): MatterBodyV1 =>
      ({ ...emptyMatter(), docTypeId: 'substitution_application', docAnswers });
    expect(requiredQuestionGaps(matter({ [KEY]: true }), requiredDef)).toEqual([]);
    expect(requiredQuestionGaps(matter({ [KEY]: false }), requiredDef)).toEqual([]);
    expect(requiredQuestionGaps(matter({}), requiredDef)).toEqual([QUESTION]);
    // The cleared record the panel stores is read the same way as an untouched one.
    let latest: Record<string, string | boolean> = { [KEY]: true };
    const view = render(<PanelHarness definition={requiredDef} initial={{ [KEY]: true }} onAnswers={(next) => { latest = next; }} />);
    fireEvent.click(screen.getByRole('button', { name: clearLabel(QUESTION) }));
    expect(requiredQuestionGaps(matter(latest), requiredDef)).toEqual([QUESTION]);
    view.unmount();
  });

  it('marks the sections drafted with the answer and takes the mark off when it is put back', () => {
    const base: MatterBodyV1 = { ...emptyMatter(), docTypeId: 'substitution_application', sections: DRAFTED, docAnswers: { [KEY]: true } };
    const cleared: MatterBodyV1 = { ...base, docAnswers: {} };
    const held = markForAnswers(null, base, cleared, 'substitution_application');
    expect(statuses(held.left)).toEqual({ facts: 'stale', grounds: 'approved', stay_application: 'stale' });
    const back: MatterBodyV1 = { ...held.left, docAnswers: { [KEY]: true } };
    const restored = markForAnswers(held, held.left, back, 'substitution_application');
    expect(restored.left.sections).toEqual(DRAFTED);
  });

  it('reads Clear answer and the question in Hindi with no English left behind', () => {
    const { container } = render(
      <UiLangProvider value="hi">
        <DocQuestionsPanel definition={substitution} answers={{ [KEY]: true }} onChange={vi.fn()} />
      </UiLangProvider>,
    );
    const button = screen.getByRole('button', { name: `${hi('doctype.answer.clear')}: ${hi('doctype.question.setting_aside_abatement')}` });
    expect(button).toHaveTextContent(hi('doctype.answer.clear'));
    expect(hi('doctype.answer.clear')).toMatch(/[\u0900-\u097F]/);
    expect(englishLeft(container, [
      hi('doctype.questions_heading'), hi('doctype.question.setting_aside_abatement'),
      hi('doctype.question.filed_under'), hi('doctype.question.deceased_party'), hi('doctype.question.deceased_side'),
      hi('doctype.question.legal_representatives'), hi('doctype.question.right_to_sue_survives'),
      hi('doctype.question.abatement_reason'),
      hi('doctype.guidance.substitution_application.filed_under'),
      hi('doctype.guidance.substitution_application.legal_representatives'),
      hi('doctype.answer.yes'), hi('doctype.answer.no'), hi('doctype.answer.clear'),
    ])).toEqual([]);
  });
});
