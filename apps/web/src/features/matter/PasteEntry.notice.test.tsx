// A notice is not asked for an impugned order: it challenges none.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PasteEntry } from './PasteEntry';

const realMatchMedia = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((media: string) => ({ matches: false, media, addEventListener: () => {},
    removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); window.matchMedia = realMatchMedia; });

const paste = (paper: string) => render(
  <PasteEntry orderText="" bareFacts="" suggestedNames={[]} registerHasParty changedSinceSnapshot={false}
    stalePreview={false} onChange={() => {}} onAddName={() => {}} onSubmit={() => {}} onRefreshPreview={() => {}}
    busy={false} paper={paper} />,
);

describe('the paste screen of a notice', () => {
  it('asks a notice for no impugned order, and every other paper as before', () => {
    paste('notice_ni_138');
    expect(document.body.textContent).not.toMatch(/impugned/i);
    expect(screen.getByLabelText('Order or document (optional)')).toBeTruthy();
    cleanup();
    paste('first_appeal');
    expect(screen.getByLabelText('Impugned order')).toBeTruthy();
  });
});
