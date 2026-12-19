// DeepSeek 5: the form's one filled next step is styled as the primary button again.
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import { SelfCheckForm } from './SelfCheckForm';

describe('SelfCheckForm primary button', () => {
  it('gives the record button the filled btn-primary style', () => {
    render(<SelfCheckForm citation="(2031) 4 ZQX 912" place="Grounds, paragraph 2" today="2031-03-14"
      onRecord={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole('button', { name: s2CiteWords['s2cite.form.save']?.en })).toHaveClass('btn-primary');
  });
});
