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
    previewSection: vi.fn(() => true), setTicked: vi.fn() } };
});

afterEach(() => { cleanup(); resetDraftAllStore(); });

describe('DraftAllPanel', () => {
  it('renders nothing for the idle state', () => {
    render(<DraftAllPanel />);
    expect(screen.queryByRole('region', { name: 'Draft all sections' })).not.toBeInTheDocument();
  });

  it('lists each request body with its note, the count line and progress', () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 2, done: 0, items: [
      { sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: false, warnings: [], ticked: false },
      { sectionId: 'grounds', title: 'Grounds', json: '{"sectionId":"grounds"}', note: 'Words from Facts will be added before this section is sent.', check: false, warnings: [], ticked: false },
    ] });
    render(<DraftAllPanel />);
    expect(screen.getByText('2 sections will be drafted, one request each.')).toBeInTheDocument();
    expect(screen.getByText('0 of 2 done')).toBeInTheDocument();
    expect(screen.getByText('{"sectionId":"facts"}')).toBeInTheDocument();
    expect(screen.getByText('Words from Facts will be added before this section is sent.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm and send all' })).toBeInTheDocument();
  });

  it.each(['en', 'hi'] as const)('says why nothing will be drafted instead of a count of 0 (%s)', (lang) => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'idle', total: 0, done: 0, items: [],
      message: lang === 'hi' ? 'हर खंड में पहले से शब्द हैं।' : 'Every section already has words.' });
    render(<UiLangProvider value={lang}><DraftAllPanel /></UiLangProvider>);
    expect(screen.queryByText(/^0 /u)).not.toBeInTheDocument();
    expect(screen.getByText(lang === 'hi' ? 'हर खंड में पहले से शब्द हैं।' : 'Every section already has words.'))
      .toBeInTheDocument();
  });

  it('says plainly that later sections also carry text drafted earlier and marked passages', () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 1, done: 0, items: [
      { sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: false, warnings: [], ticked: false },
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

  it('shows each warned body its warnings in full with one tick, and withholds Confirm and send all until every tick is set', async () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 2, done: 0, blocked: true, items: [
      { sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: true,
        warnings: ['Part of a registered name can still be read: Tandakar'], ticked: false },
      { sectionId: 'grounds', title: 'Grounds', json: '{"sectionId":"grounds"}', note: null, check: false,
        warnings: [], ticked: false },
    ] });
    render(<DraftAllPanel />);
    expect(screen.queryByRole('button', { name: 'Confirm and send all' })).not.toBeInTheDocument();
    expect(screen.getByText('Part of a registered name can still be read: Tandakar')).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox', { name: /I have checked this/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole('checkbox', { name: /I have checked this/ }));
    expect(draftAllActions.setTicked).toHaveBeenCalledWith('facts', true);
    expect(draftAllActions.confirm).not.toHaveBeenCalled();
    cleanup();
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 2, done: 0, blocked: false, items: [
      { sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: true,
        warnings: ['Part of a registered name can still be read: Tandakar'], ticked: true },
    ] });
    render(<DraftAllPanel />);
    expect(screen.getByRole('button', { name: 'Confirm and send all' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /I have checked this/ })).toBeChecked();
  });

  it('shows the warnings and the tick in Hindi', () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 1, done: 0, blocked: true, items: [
      { sectionId: 'facts', title: 'तथ्य', json: '{"sectionId":"facts"}', note: null, check: true,
        warnings: ['पंजीकृत नाम का एक भाग अभी पढ़ा जा सकता है: तंडकर'], ticked: false },
    ] });
    render(<UiLangProvider value="hi"><DraftAllPanel /></UiLangProvider>);
    expect(screen.queryByRole('button', { name: 'पुष्टि करके सभी भेजें' })).not.toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'इस पाठ की चेतावनियाँ' })).toHaveTextContent('पंजीकृत नाम का एक भाग अभी पढ़ा जा सकता है: तंडकर');
    expect(screen.getByRole('checkbox', { name: /मैंने इसे जाँच लिया है/ })).toBeInTheDocument();
  });

  it.each([
    ['running', 'You can tick this when the run has stopped.'],
    ['paused', 'Press Go on. The list opens again and you can tick it there.'],
    ['stopped', 'Press Go on. The list opens again and you can tick it there.'],
  ] as const)('disables the tick outside preview with its reason while %s', (phase, reason) => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase, total: 2, done: 1, items: [
      { sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: true,
        warnings: ['Part of a registered name can still be read: Tandakar'], ticked: false },
    ] });
    render(<DraftAllPanel />);
    const tick = screen.getByRole('checkbox', { name: /I have checked this/ });
    expect(tick).toBeDisabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
    const described = tick.getAttribute('aria-describedby');
    expect(described).toBeTruthy();
    expect(described!.split(' ').map((id) => document.getElementById(id)?.textContent ?? '').join(' '))
      .toContain(reason);
  });

  it('shows no tick and no Go on once the run is finished', () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'done', total: 1, done: 1, items: [
      { sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: true,
        warnings: ['Part of a registered name can still be read: Tandakar'], ticked: true },
    ] });
    render(<DraftAllPanel />);
    expect(screen.getByRole('region')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Go on' })).toBeNull();
  });

  it('leaves the tick enabled in preview', () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'preview', total: 1, done: 0, blocked: true, items: [
      { sectionId: 'facts', title: 'Facts', json: '{"sectionId":"facts"}', note: null, check: true,
        warnings: ['Part of a registered name can still be read: Tandakar'], ticked: false },
    ] });
    render(<DraftAllPanel />);
    expect(screen.getByRole('checkbox', { name: /I have checked this/ })).toBeEnabled();
  });

  it('says the disabled tick reason in Hindi', () => {
    setDraftAll({ ...IDLE_DRAFT_ALL, phase: 'paused', total: 1, done: 1, items: [
      { sectionId: 'facts', title: 'तथ्य', json: '{"sectionId":"facts"}', note: null, check: true,
        warnings: ['पंजीकृत नाम का एक भाग अभी पढ़ा जा सकता है: तंडकर'], ticked: false },
    ] });
    render(<UiLangProvider value="hi"><DraftAllPanel /></UiLangProvider>);
    expect(screen.getByText('आगे बढ़ें दबाएँ। सूची फिर से खुलेगी और आप वहाँ उस पर निशान लगा सकते हैं।'))
      .toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /मैंने इसे जाँच लिया है/ })).toBeDisabled();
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
