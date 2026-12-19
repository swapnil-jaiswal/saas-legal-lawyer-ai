// The first-draft note shows the existing words once per stage (decision 6.15), in either language.
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { englishLeft, renderHindi } from '../i18n/testing';
import { FirstDraftNote } from './FirstDraftNote';

const NOTE_EN = 'Every output is a first draft. Read it through and check it before you rely on it.';
const NOTE_HI = 'हर नतीजा एक पहला मसौदा है। उस पर भरोसा करने से पहले उसे पूरा पढ़ें और जाँच लें।';

describe('FirstDraftNote', () => {
  it('shows the existing first-draft words in English', () => {
    const { container } = render(<FirstDraftNote />);
    expect(screen.getByText(NOTE_EN)).toHaveClass('first-draft-note');
    expect(container.querySelector('.first-draft-note')).not.toBeNull();
  });

  it('shows the same words in Hindi and leaves no English behind', () => {
    const { container } = renderHindi(<FirstDraftNote />);
    expect(screen.getByText(NOTE_HI)).toBeInTheDocument();
    expect(englishLeft(container)).toEqual([]);
  });
});
