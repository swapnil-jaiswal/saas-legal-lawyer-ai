import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { SectionSpec } from '@arzi/core/matter';
import type { SectionsScreenProps } from '../../contract';
import { SectionsScreen } from './SectionsScreen';
import { IDLE_DRAFT_ALL, registerDraftAll, resetDraftAllStore, setDraftAll } from '../../app/draftAllStore';

const spec = (id: SectionSpec['id'], title: string): SectionSpec =>
  ({ id, document: 'petition', title, source: 'model', requiresFacts: false, contextFrom: [] });
const catalogue = [spec('facts', 'Facts'), spec('grounds', 'Grounds')];

function setup(over: Partial<SectionsScreenProps> = {}) {
  const props: SectionsScreenProps & { instructions?: Readonly<Record<string, string>> } = {
    catalogue, document: 'petition', onDocument: vi.fn(), sections: {}, labels: new Map(), render: (t) => t,
    baseParagraphs: () => [], busy: null, error: null, onGenerate: vi.fn(), onRevise: vi.fn(),
    onSelectRevision: vi.fn(), onApprove: vi.fn(), onAnalyzeContradictions: vi.fn(), onSetBasis: vi.fn(), ...over,
  };
  render(<SectionsScreen {...props} />);
  return props;
}

beforeEach(() => { vi.stubEnv('VITE_DRAFT_ALL', 'on'); });
afterEach(() => { cleanup(); resetDraftAllStore(); vi.unstubAllEnvs(); });

describe('SectionsScreen Draft all', () => {
  it('shows neither the button nor the panel while the switch is off or missing', () => {
    for (const value of ['', 'off', undefined]) {
      vi.stubEnv('VITE_DRAFT_ALL', value);
      setup();
      act(() => { setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 1 }); });
      expect(screen.queryByRole('button', { name: 'Draft all' })).toBeNull();
      expect(screen.queryByText('Draft all sections')).toBeNull();
      cleanup();
    }
  });

  it('offers Draft all disabled while a call runs, and asks the registered hook to start', async () => {
    const control = { start: vi.fn(), stop: vi.fn(), goOn: vi.fn(), cancel: vi.fn(), confirm: vi.fn(),
      previewSection: vi.fn(() => true), addJudgments: vi.fn(), withoutJudgments: vi.fn(), setTicked: vi.fn() };
    const off = registerDraftAll(control);
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Draft all' }));
    expect(control.start).toHaveBeenCalledTimes(1);
    cleanup();
    setup({ busy: 'facts' });
    expect(screen.getByRole('button', { name: 'Draft all' })).toBeDisabled();
    off();
  });

  it.each(['petition', 'stay'] as const)('asks the hook to plan the document of the tab it is pressed on (%s)', async (document) => {
    const control = { start: vi.fn(), stop: vi.fn(), goOn: vi.fn(), cancel: vi.fn(), confirm: vi.fn(),
      previewSection: vi.fn(() => true), addJudgments: vi.fn(), withoutJudgments: vi.fn(), setTicked: vi.fn() };
    const off = registerDraftAll(control);
    setup({ document, catalogue: [...catalogue, { ...spec('stay_application' as SectionSpec['id'], 'Stay application'),
      document: 'stay' }] });
    await userEvent.click(screen.getByRole('button', { name: 'Draft all' }));
    expect(control.start).toHaveBeenCalledWith(document);
    off();
  });

  it('shows the panel from the store and passes its presses to the hook', async () => {
    const control = { start: vi.fn(), stop: vi.fn(), goOn: vi.fn(), cancel: vi.fn(), confirm: vi.fn(),
      previewSection: vi.fn(() => true), addJudgments: vi.fn(), withoutJudgments: vi.fn(), setTicked: vi.fn() };
    const off = registerDraftAll(control);
    setup();
    act(() => {
      setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 1, done: 0,
        items: [{ sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: false, warnings: [], ticked: false }] });
    });
    expect(screen.getByText('{"sectionId":"facts"}')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm and send all' }));
    expect(control.confirm).toHaveBeenCalledTimes(1);
    act(() => {
      setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'stopped', total: 1, done: 1, canGoOn: true });
    });
    await userEvent.click(screen.getByRole('button', { name: 'Go on' }));
    expect(control.goOn).toHaveBeenCalledTimes(1);
    off();
  });
});
