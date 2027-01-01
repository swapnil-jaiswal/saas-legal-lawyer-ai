import { describe, expect, it, vi } from 'vitest';
import {
  draftAllActions, getDraftAll, isDraftAllRegistered, registerDraftAll, resetDraftAllStore, setDraftAll,
  subscribeDraftAll,
} from './draftAllStore';

describe('draftAllStore', () => {
  it('holds the view and tells its listeners when the view changes', () => {
    resetDraftAllStore();
    const listener = vi.fn();
    const off = subscribeDraftAll(listener);
    setDraftAll({ ...getDraftAll(), phase: 'running', total: 2, done: 1 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getDraftAll().phase).toBe('running');
    expect(getDraftAll().total).toBe(2);
    off();
    setDraftAll({ ...getDraftAll(), phase: 'done' });
    expect(listener).toHaveBeenCalledTimes(1);
    resetDraftAllStore();
  });

  it('sends the panel presses to the registered hook and forgets them when it is gone', () => {
    resetDraftAllStore();
    const control = { start: vi.fn(), stop: vi.fn(), goOn: vi.fn(), cancel: vi.fn(), confirm: vi.fn(),
      addJudgments: vi.fn(), withoutJudgments: vi.fn(), previewSection: vi.fn(() => true), setTicked: vi.fn() };
    const off = registerDraftAll(control);
    expect(isDraftAllRegistered()).toBe(true);
    draftAllActions.start();
    draftAllActions.stop();
    draftAllActions.goOn();
    draftAllActions.cancel();
    draftAllActions.confirm();
    draftAllActions.addJudgments();
    draftAllActions.withoutJudgments();
    expect(control.addJudgments).toHaveBeenCalledTimes(1);
    expect(control.withoutJudgments).toHaveBeenCalledTimes(1);
    expect(draftAllActions.previewSection('facts')).toBe(true);
    expect(control.previewSection).toHaveBeenCalledWith('facts');
    expect(control.start).toHaveBeenCalledTimes(1);
    expect(control.stop).toHaveBeenCalledTimes(1);
    expect(control.goOn).toHaveBeenCalledTimes(1);
    expect(control.cancel).toHaveBeenCalledTimes(1);
    expect(control.confirm).toHaveBeenCalledTimes(1);
    off();
    expect(isDraftAllRegistered()).toBe(false);
    draftAllActions.start();
    expect(control.start).toHaveBeenCalledTimes(1);
    resetDraftAllStore();
  });
});
