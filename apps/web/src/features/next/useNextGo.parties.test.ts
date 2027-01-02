// A Parties step asked from the next line passes a field to the reveal, so the focus lands inside the Parties step:
// an empty name box of the open party form first, else the first role button of a party that has no role yet, else
// the Add party button. None found passes null as before. Only invented names.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { NextStep } from '@arzi/core/nextStep';
import { useNextGo } from './useNextState';

const partiesStep: NextStep = {
  place: 'parties', stage: 'brief', focus: 'respondent', count: 1,
  key: 'next_step.one_side', params: {}, button: 'next_step.btn_add_other_side',
  buttonParams: { side: 'respondent' },
};

const registerHtml = (parts: { dialog?: boolean; nameValue?: string; roles?: boolean; add?: boolean }): string => {
  const dialog = parts.dialog === true
    ? `<div role="dialog" aria-modal="true"><div class="party-sheet">
        <input id="party-name-input" type="text" value="${parts.nameValue ?? ''}" />
      </div></div>`
    : '';
  const roles = parts.roles === false ? '' : `
    <button type="button" id="party-role-0" data-party-role="true">Petitioner</button>
    <button type="button" id="party-role-1" data-party-role="true">Respondent</button>`;
  const add = parts.add === false ? '' : '<button type="button" id="party-register-add">Add party</button>';
  return `<div id="party-register">${dialog}${roles}${add}</div>`;
};

const pressParties = (): { field: string | null | undefined; steps: string[]; stages: string[] } => {
  const setStage = vi.fn();
  const setStep = vi.fn();
  const requestReveal = vi.fn();
  const { result } = renderHook(() => useNextGo({
    setStage, setStep, requestReveal, setDraftView: vi.fn(),
  }));
  act(() => { result.current(partiesStep); });
  return {
    field: requestReveal.mock.calls[0]?.[1],
    steps: setStep.mock.calls.map((call) => String(call[0])),
    stages: setStage.mock.calls.map((call) => String(call[0])),
  };
};

afterEach(() => { document.body.innerHTML = ''; });

describe('useNextGo: the Parties step moves the focus inside the Parties step', () => {
  it('first an empty name box of the party form when it is open', () => {
    document.body.innerHTML = registerHtml({ dialog: true, nameValue: '' });
    const pressed = pressParties();
    expect(pressed.stages).toContain('brief');
    expect(pressed.steps).toContain('parties');
    expect(pressed.field).toBe('party-name-input');
  });

  it('an open form with a typed name goes on to the first role button of a party without a role', () => {
    document.body.innerHTML = registerHtml({ dialog: true, nameValue: 'Zorvan Quillfeather' });
    expect(pressParties().field).toBe('party-role-0');
  });

  it('with a side missing, the missing side role button comes before the first', () => {
    document.body.innerHTML = `<div id="party-register">
      <button type="button" id="party-role-0-petitioner" data-party-role="petitioner">Petitioner</button>
      <button type="button" id="party-role-0-respondent" data-party-role="respondent">Respondent</button>
      <button type="button" id="party-role-0-other_person" data-party-role="other_person">Someone else</button>
      <button type="button" id="party-register-add">Add party</button></div>`;
    expect(pressParties().field).toBe('party-role-0-respondent');
  });

  it('else the first role button of a party that has no role yet', () => {
    document.body.innerHTML = registerHtml({ roles: true });
    expect(pressParties().field).toBe('party-role-0');
  });

  it('else the Add party button', () => {
    document.body.innerHTML = registerHtml({ roles: false });
    expect(pressParties().field).toBe('party-register-add');
  });

  it('no party register on screen passes null as today', () => {
    document.body.innerHTML = '';
    expect(pressParties().field).toBeNull();
  });
});
