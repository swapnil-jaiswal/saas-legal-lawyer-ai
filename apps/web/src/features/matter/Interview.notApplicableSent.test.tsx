// An answer marked "Not applicable" stays in its box, but the advocate has taken it back: no paper prints it, so the
// drafting request must not carry it either.
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { InterviewAnswer } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { promptMatterFreeTexts, toPromptMatter } from '@arzi/core/sections';
import { Interview } from './Interview';

const WORDS = 'आदेश की जानकारी देर से हुई, so the delay is explained.';

describe('an answer marked not applicable', () => {
  it('leaves the drafting request, and returns when the tick is taken off', () => {
    let answers: InterviewAnswer[] = [];
    const Held = () => {
      const [held, setHeld] = useState<InterviewAnswer[]>([]);
      answers = held;
      return <Interview answers={held} mode="full_form" onModeChange={() => {}} stay={{ sought: false, interimRelief: '' }}
        onStayChange={() => {}}
        onAnswer={(next) => setHeld((list) => [...list.filter((entry) => entry.key !== next.key), next])} />;
    };
    render(<Held />);
    const sent = () => promptMatterFreeTexts(toPromptMatter({ ...emptyMatter(), interview: answers }));

    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: WORDS } });
    expect(sent()).toContain(WORDS);

    const tick = screen.getAllByRole('checkbox', { name: 'Not applicable' })[0]!;
    fireEvent.click(tick);
    expect(sent()).not.toContain(WORDS);
    expect(screen.getAllByRole('textbox')[0]).toHaveValue(WORDS);

    fireEvent.click(tick);
    expect(sent()).toContain(WORDS);
  });
});
