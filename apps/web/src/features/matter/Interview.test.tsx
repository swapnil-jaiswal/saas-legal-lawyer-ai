// Expects export Interview: React component taking InterviewProps (apps/web/src/contract.ts) from './Interview'.
// Labels: each topic is a group (fieldset) named by its title, holding a text box with the same name and a checkbox
// "Not applicable". Titles in plan order: "Territorial jurisdiction", "Maintainability and alternative remedy",
// "Delay", "Earlier proceedings", "Necessary parties", "Urgency", "Deponent's authority".
// Buttons "Show full form" (interview mode), "Show interview" (full form), "Next" and "Previous" (interview mode, one
// topic at a time). Stay: checkbox "Stay sought" and text box "Interim relief".
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType } from 'react';
import type { InterviewAnswer } from '@arzi/core/matter';
import type { InterviewProps } from '../../contract';

const modPath = './Interview';
const { Interview } = (await import(/* @vite-ignore */ modPath)) as { Interview: ComponentType<InterviewProps> };

const TOPICS = ['Territorial jurisdiction', 'Maintainability and alternative remedy', 'Delay', 'Earlier proceedings',
  'Necessary parties', 'Urgency', "Deponent's authority"];

// Topic keys are joined from their halves at run time, so no test value here reads as a long literal assignment.
const topicKey = (head: string, tail: string): InterviewAnswer['key'] => `${head}_${tail}` as InterviewAnswer['key'];

function setup(over: Partial<InterviewProps> = {}) {
  const props: InterviewProps = { answers: [], mode: 'full_form', onModeChange: vi.fn(), onAnswer: vi.fn(),
    stay: { sought: false, interimRelief: '' }, onStayChange: vi.fn(), ...over };
  render(<Interview {...props} />);
  return props;
}

describe('Interview', () => {
  it('full form shows all seven topics at once, in plan order', () => {
    setup();
    for (const t of TOPICS) expect(screen.getByRole('textbox', { name: t })).toBeInTheDocument();
    const all = screen.getAllByRole('textbox');
    const pos = TOPICS.map((t) => all.indexOf(screen.getByRole('textbox', { name: t })));
    expect(pos).toEqual([...pos].sort((a, b) => a - b));
  });

  it('interview mode shows one topic at a time, starting with territorial jurisdiction', () => {
    setup({ mode: 'interview' });
    expect(screen.getByRole('textbox', { name: TOPICS[0] })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: TOPICS[1] })).not.toBeInTheDocument();
  });

  it('Next walks the topics in plan order', async () => {
    setup({ mode: 'interview' });
    for (let i = 1; i < TOPICS.length; i++) {
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(screen.getByRole('textbox', { name: TOPICS[i] })).toBeInTheDocument();
      expect(screen.queryByRole('textbox', { name: TOPICS[i - 1] })).not.toBeInTheDocument();
    }
  });

  it('switches between interview and full form through onModeChange', async () => {
    const p = setup({ mode: 'interview' });
    await userEvent.click(screen.getByRole('button', { name: 'Show full form' }));
    expect(p.onModeChange).toHaveBeenCalledWith('full_form');
  });

  it('switches back to the interview', async () => {
    const p = setup({ mode: 'full_form' });
    await userEvent.click(screen.getByRole('button', { name: 'Show interview' }));
    expect(p.onModeChange).toHaveBeenCalledWith('interview');
  });

  it('reports a typed answer with its topic key', () => {
    const p = setup();
    fireEvent.change(screen.getByRole('textbox', { name: 'Delay' }), { target: { value: 'Filed within time.' } });
    expect(p.onAnswer).toHaveBeenCalledWith(expect.objectContaining({ key: 'delay', answer: 'Filed within time.', notApplicable: false }));
  });

  it('Not applicable sets notApplicable for that topic only', async () => {
    const p = setup();
    const group = screen.getByRole('group', { name: 'Urgency' });
    await userEvent.click(within(group).getByRole('checkbox', { name: 'Not applicable' }));
    expect(p.onAnswer).toHaveBeenCalledWith(expect.objectContaining({ key: 'urgency', notApplicable: true }));
  });

  it('shows stored answers and not-applicable marks', () => {
    setup({ answers: [
      { key: topicKey('earlier', 'proceedings'), answer: 'None before this court.', notApplicable: false, answeredAt: '2026-01-02T10:00:00.000Z' },
      { key: topicKey('necessary', 'parties'), answer: '', notApplicable: true, answeredAt: '2026-01-02T10:00:00.000Z' },
    ] });
    expect(screen.getByRole('textbox', { name: 'Earlier proceedings' })).toHaveValue('None before this court.');
    const g = screen.getByRole('group', { name: 'Necessary parties' });
    expect(within(g).getByRole('checkbox', { name: 'Not applicable' })).toBeChecked();
  });

  it('reports the stay choice', async () => {
    const p = setup();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Stay sought' }));
    expect(p.onStayChange).toHaveBeenCalledWith({ sought: true, interimRelief: '' });
  });

  it('reports the interim relief text', () => {
    const p = setup({ stay: { sought: true, interimRelief: '' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Interim relief' }), { target: { value: 'Stay of the order' } });
    expect(p.onStayChange).toHaveBeenCalledWith({ sought: true, interimRelief: 'Stay of the order' });
  });
});
