// Stage 6 wiring: the address accepts the four stages and the old tab ids, and the old ids map onto a stage.
import { describe, expect, it } from 'vitest';
import { ADDRESS_TABS, stageOfTab, nextStage, nextStep, previousStep, ENTRY_STEPS } from './stages';
import { hashToPlace, placeToHash } from './navHistory';

describe('stage 6 address and stage ids', () => {
  it('maps every old tab id onto one of the four stages', () => {
    expect(stageOfTab('entry')).toBe('brief');
    expect(stageOfTab('preview')).toBe('brief');
    expect(stageOfTab('sections')).toBe('draft');
    expect(stageOfTab('questions')).toBe('draft');
    expect(stageOfTab('authorities')).toBe('authorities');
    expect(stageOfTab('export')).toBe('check');
    expect(stageOfTab('brief')).toBe('brief');
    expect(stageOfTab('nonsense')).toBeNull();
  });

  it('answers null for prototype keys', () => {
    expect(stageOfTab('constructor')).toBeNull();
    expect(stageOfTab('toString')).toBeNull();
    expect(stageOfTab('__proto__')).toBeNull();
  });

  it('reads an old address and a new one alike', () => {
    const views = ['due', 'drafts'];
    expect(hashToPlace('#/draft/d1/sections', views, ADDRESS_TABS)?.tab).toBe('sections');
    expect(hashToPlace('#/draft/d1/draft', views, ADDRESS_TABS)?.tab).toBe('draft');
    expect(placeToHash({ view: 'drafts', draft: 'd1', tab: 'authorities' })).toBe('#/draft/d1/authorities');
  });

  it('walks stages and steps in order', () => {
    expect(nextStage('brief')).toBe('draft');
    expect(nextStage('draft')).toBe('authorities');
    expect(nextStage('authorities')).toBe('check');
    expect(nextStage('check')).toBeNull();
    expect(nextStep('overview')).toBe('parties');
    expect(nextStep('parties')).toBe('order');
    expect(previousStep('order')).toBe('parties');
    expect(nextStep(ENTRY_STEPS[ENTRY_STEPS.length - 1]!.id)).toBeNull();
    expect(previousStep('overview')).toBeNull();
    expect(previousStep('diary')).toBe('facts');
  });
});
