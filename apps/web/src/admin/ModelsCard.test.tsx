// The admin page's AI models card: presentational only. The example answer of the relay notes (invented) shows the
// six columns, the warning line on the first row, the settings line with the month and the other models part.
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import type { AdminModelsResponse } from '@arzi/core/limits';
import { ModelsCard } from './ModelsCard';

const EXAMPLE: AdminModelsResponse = {
  month: '2030-01',
  source: 'settings_file',
  rows: [
    { fn: 'extract', task: 'extract', model: 'model-b', level: 'low', calls: 2, microUsd: 300,
      answeredModel: 'model-answered-a' },
    { fn: 'reading.summary', task: 'reading_summary', model: 'model-t', level: 'medium', calls: null, microUsd: null,
      answeredModel: null },
    { fn: 'section.grounds', task: 'draft_section', model: 'model-a', level: 'high', calls: 3, microUsd: 90,
      answeredModel: null },
  ],
  otherModels: [
    { fn: 'extract', model: 'model-old', calls: 1, microUsd: 50, answeredModel: null },
    { fn: 'ghost.fn', model: 'model-a', calls: 4, microUsd: 70, answeredModel: 'model-answered-b' },
  ],
};

describe('ModelsCard', () => {
  it('shows the six column heads and one row per group', () => {
    render(<ModelsCard answer={EXAMPLE} />);
    const table = screen.getAllByRole('table')[0] as HTMLElement;
    const heads = within(table).getAllByRole('columnheader').map((h) => h.textContent);
    expect(heads).toEqual(['Function', 'Family', 'Version', 'Thinking level', "This month's cost", 'Calls']);
    const bodyRows = within(table).getAllByRole('row');
    expect(bodyRows).toHaveLength(4);
  });

  it('shows the warning line on the first row only', () => {
    render(<ModelsCard answer={EXAMPLE} />);
    expect(screen.getAllByText('The last answer came from model-answered-a, not from the version set here.'))
      .toHaveLength(1);
  });

  it('says where the settings come from and which month they cover', () => {
    render(<ModelsCard answer={EXAMPLE} />);
    expect(screen.getByText("These settings come from the server's settings file.")).toBeTruthy();
    expect(screen.getByText(/2030-01/)).toBeTruthy();
  });

  it('shows the other models part with function, version, cost and calls', () => {
    render(<ModelsCard answer={EXAMPLE} />);
    expect(screen.getByText('Used this month with another model')).toBeTruthy();
    expect(screen.getByText('model-old')).toBeTruthy();
    expect(screen.getByText('ghost.fn')).toBeTruthy();
  });

  it('leaves the other models part out when there are none', () => {
    render(<ModelsCard answer={{ ...EXAMPLE, otherModels: [] }} />);
    expect(screen.queryByText('Used this month with another model')).toBeNull();
  });

  it('shows the panel words when the settings come from the panel', () => {
    render(<ModelsCard answer={{ ...EXAMPLE, source: 'panel' }} />);
    expect(screen.getByText('These settings come from this panel.')).toBeTruthy();
    expect(screen.queryByText("These settings come from the server's settings file.")).toBeNull();
  });

  it('shows the red damaged line when the saved settings cannot be read', () => {
    render(<ModelsCard answer={{ ...EXAMPLE, source: 'damaged' }} />);
    const line = screen.getByText("The saved settings can't be read. Arzi uses the server's settings file.");
    expect(line).toBeTruthy();
    expect(line.className).toContain('admin-models__note--damaged');
  });

  it('an unknown source still reads as the settings-file words', () => {
    render(<ModelsCard answer={{ ...EXAMPLE, source: 'something_else' }} />);
    expect(screen.getByText("These settings come from the server's settings file.")).toBeTruthy();
  });
});
