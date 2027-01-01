import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DraftAllPanel } from './DraftAllPanel';
import { UiLangProvider } from '../../i18n/language';
import { draftAllActions, resetDraftAllStore, setDraftAll, IDLE_DRAFT_ALL } from '../../app/draftAllStore';

vi.mock('../../app/draftAllStore', async (original) => {
  const mod = await original<typeof import('../../app/draftAllStore')>();
  return { ...mod, draftAllActions: { start: vi.fn(), stop: vi.fn(), goOn: vi.fn(), cancel: vi.fn(), confirm: vi.fn(),
    addJudgments: vi.fn(), withoutJudgments: vi.fn(),
    previewSection: vi.fn(() => true) } };
});

afterEach(() => { cleanup(); resetDraftAllStore(); });

describe('DraftAllPanel', () => {
  it('renders nothing for the idle state', () => {
    render(<DraftAllPanel />);
    expect(screen.queryByRole('region', { name: 'Draft all sections' })).not.toBeInTheDocument();
  });

  it('lists each request body with its note, the count line and progress', () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 2, done: 0, items: [
      { sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: false },
      { sectionId: 'grounds', title: 'Grounds', json: '{"sectionId":"grounds"}', note: 'Words from Facts will be added before this section is sent.', check: false },
    ] });
    render(<DraftAllPanel />);
    expect(screen.getByText('2 sections will be drafted, one request each.')).toBeInTheDocument();
    expect(screen.getByText('0 of 2 done')).toBeInTheDocument();
    expect(screen.getByText('{"sectionId":"facts"}')).toBeInTheDocument();
    expect(screen.getByText('Words from Facts will be added before this section is sent.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm and send all' })).toBeInTheDocument();
  });

  it('says plainly that later sections also carry text drafted earlier and marked passages', () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 1, done: 0, items: [
      { sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: false },
    ] });
    render(<DraftAllPanel />);
    expect(screen.getByText(/later sections also carry text drafted earlier in the run and marked passages/i))
      .toBeInTheDocument();
  });

  it('asks once about judgments before Grounds with Add judgments and Go on without', async () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'paused', total: 2, done: 1, askJudgments: true,
      message: 'No judgment has a marked passage under Authorities yet.' });
    render(<DraftAllPanel />);
    expect(screen.getByRole('button', { name: 'Add judgments' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Go on without' }));
    expect(draftAllActions.withoutJudgments).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Add judgments' }));
    expect(draftAllActions.addJudgments).toHaveBeenCalledTimes(1);
  });

  it('shows Stop while running and Go on when stopped', async () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'running', total: 2, done: 1, items: [], canStop: true });
    render(<DraftAllPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(draftAllActions.stop).toHaveBeenCalledTimes(1);
    cleanup();
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'stopped', total: 2, done: 1, canGoOn: true,
      message: 'The run stopped. Finished sections are kept.' });
    render(<DraftAllPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Go on' }));
    expect(draftAllActions.goOn).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(draftAllActions.cancel).toHaveBeenCalledTimes(1);
  });

  it('withholds Confirm and send all when a listed body needs a check and opens that section\'s own sheet', async () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 2, done: 0, blocked: true, items: [
      { sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: true },
      { sectionId: 'grounds', title: 'Grounds', json: '{"sectionId":"grounds"}', note: null, check: false },
    ] });
    render(<DraftAllPanel />);
    expect(screen.queryByRole('button', { name: 'Confirm and send all' })).not.toBeInTheDocument();
    expect(screen.getByText(/needs a check/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open Facts' }));
    expect(draftAllActions.previewSection).toHaveBeenCalledWith('facts');
    expect(draftAllActions.confirm).not.toHaveBeenCalled();
  });

  it('names the checked section and its button in Hindi', () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 1, done: 0, blocked: true, items: [
      { sectionId: 'facts', title: 'तथ्य', json: '{"sectionId":"facts"}', note: null, check: true },
    ] });
    render(<UiLangProvider value="hi"><DraftAllPanel /></UiLangProvider>);
    expect(screen.queryByRole('button', { name: 'पुष्टि करके सभी भेजें' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'तथ्य खोलें' })).toBeInTheDocument();
  });

  it('offers the next section after one was drafted and only opens its preview', async () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'stopped', total: 2, done: 1, canGoOn: true,
      next: { sectionId: 'grounds', title: 'Grounds' } });
    render(<DraftAllPanel />);
    await userEvent.click(screen.getByRole('button', { name: 'Draft next section: Grounds' }));
    expect(draftAllActions.previewSection).toHaveBeenCalledWith('grounds');
    expect(draftAllActions.confirm).not.toHaveBeenCalled();
    expect(draftAllActions.start).not.toHaveBeenCalled();
  });
});
