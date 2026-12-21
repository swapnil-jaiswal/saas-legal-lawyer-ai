// The side-label choice on screen follows the write: it changes only when the writer accepts it, a missing or
// refusing writer keeps the old choice and shows the app's usual not-saved line, and nothing is held across drafts.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { definitionFor } from '@arzi/core/buildDocument';
import { UiLangProvider } from '../../i18n/language';
import { DocTypeLabels } from './DocTypeLabels';
import { choosePartyLabels, registerPartyLabelsWriter, syncPartyLabelsChoice } from './partyLabelsChoice';

const FIRST_APPEAL = definitionFor('first_appeal')!;
const NOT_SAVED = 'Your change was not saved. Your draft is as it was before. Try again.';

const renderLabels = () => render(
  <UiLangProvider value="en">
    <DocTypeLabels definition={FIRST_APPEAL} />
  </UiLangProvider>,
);

afterEach(() => {
  cleanup();
  act(() => {
    registerPartyLabelsWriter('d-test', null);
    registerPartyLabelsWriter('d-other', null);
  });
});

describe('the party-label choice on screen', () => {
  it('stays at the matter value and shows the not-saved line when no writer is registered', () => {
    registerPartyLabelsWriter('d-test', null);
    renderLabels();
    const select = screen.getByLabelText('Party labels') as HTMLSelectElement;
    expect(select.value).toBe('automatic');
    fireEvent.change(select, { target: { value: 'plaintiff_defendant' } });
    expect(select.value).toBe('automatic');
    expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
    expect(choosePartyLabels('appellant_respondent')).toBe(false);
  });

  it('stays at the matter value and shows the not-saved line when the writer refuses', () => {
    const writer = vi.fn(() => false);
    registerPartyLabelsWriter('d-test', writer);
    renderLabels();
    const select = screen.getByLabelText('Party labels') as HTMLSelectElement;
    expect(select.value).toBe('automatic');
    fireEvent.change(select, { target: { value: 'appellant_respondent' } });
    expect(writer).toHaveBeenCalledTimes(1);
    expect(writer).toHaveBeenCalledWith('appellant_respondent');
    expect(select.value).toBe('automatic');
    expect(screen.getByRole('alert')).toHaveTextContent(NOT_SAVED);
  });

  it('changes on screen only after the writer accepts the choice', () => {
    const writer = vi.fn(() => true);
    registerPartyLabelsWriter('d-test', writer);
    renderLabels();
    const select = screen.getByLabelText('Party labels') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'plaintiff_defendant' } });
    expect(writer).toHaveBeenCalledWith('plaintiff_defendant');
    expect(select.value).toBe('plaintiff_defendant');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('holds nothing across drafts after the previous draft unmounts', () => {
    registerPartyLabelsWriter('d-test', () => true);
    act(() => { syncPartyLabelsChoice('d-test', 'petitioner_respondent'); });
    const first = renderLabels();
    expect((screen.getByLabelText('Party labels') as HTMLSelectElement).value).toBe('petitioner_respondent');
    first.unmount();
    act(() => { registerPartyLabelsWriter('d-test', null); });
    registerPartyLabelsWriter('d-other', () => true);
    renderLabels();
    expect((screen.getByLabelText('Party labels') as HTMLSelectElement).value).toBe('automatic');
  });

  it('does not show one draft choice while another draft is registered', () => {
    registerPartyLabelsWriter('d-test', () => true);
    act(() => { syncPartyLabelsChoice('d-test', 'appellant_respondent'); });
    registerPartyLabelsWriter('d-other', () => true);
    renderLabels();
    expect((screen.getByLabelText('Party labels') as HTMLSelectElement).value).toBe('automatic');
  });
});
