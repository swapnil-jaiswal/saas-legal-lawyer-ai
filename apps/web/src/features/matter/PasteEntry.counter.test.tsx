// The counter affidavit answers a writ petition: the box asks for that petition, not an impugned order.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import { renderHindi } from '../../i18n/testing';
import { PasteEntry } from './PasteEntry';

const realMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((media: string) => ({ matches: false, media, addEventListener: () => {},
    removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); window.matchMedia = realMatchMedia; });

const paste = (paper: string) => (
  <PasteEntry orderText="" bareFacts="" suggestedNames={[]} registerHasParty changedSinceSnapshot={false}
    stalePreview={false} onChange={() => {}} onAddName={() => {}} onSubmit={() => {}} onRefreshPreview={() => {}}
    busy={false} paper={paper} />
);

describe('the paste screen of a counter affidavit', () => {
  it('asks in English for the petition answered and not an impugned order', () => {
    render(paste('counter_affidavit'));
    expect(document.body.textContent).not.toMatch(/impugned|order and the/i);
    expect(screen.getByLabelText('Petition answered (optional)')).toBeTruthy();
    expect(document.body.textContent).toContain('Paste the petition the counter affidavit answers');
  });

  it('asks in Hindi for the petition answered and not an impugned order', () => {
    renderHindi(paste('counter_affidavit'));
    expect(screen.getByLabelText(translate('hi', 'facts.petition_answered'))).toBeTruthy();
    expect(document.body.textContent).toContain(translate('hi', 'facts.paste_intro_petition'));
  });
});
