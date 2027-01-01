// A reply paper's paste screen names the paper being answered.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PasteEntry } from './PasteEntry';
import { UiLangProvider } from '../../i18n/language';
import type { ReactNode } from 'react';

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

const pasteHi = (paper: string) => render(
  <PasteEntry orderText="" bareFacts="" suggestedNames={[]} registerHasParty changedSinceSnapshot={false}
    stalePreview={false} onChange={() => {}} onAddName={() => {}} onSubmit={() => {}} onRefreshPreview={() => {}}
    busy={false} paper={paper} />,
  { wrapper: ({ children }: { children: ReactNode }) => <UiLangProvider value="hi">{children}</UiLangProvider> },
);

describe('the paste screen of a reply paper', () => {
  it('names the written statement or reply being answered for replication and rejoinder', () => {
    for (const paper of ['replication', 'rejoinder']) {
      paste(paper);
      expect(screen.getByLabelText('Written statement or reply you are answering (optional)')).toBeTruthy();
      expect(screen.getByText('Paste the written statement or reply you are answering, and the bare facts as you have them. The interview follows.')).toBeTruthy();
      cleanup();
    }
  });

  it('names the counter affidavit being answered for the writ rejoinder affidavit', () => {
    paste('writ_rejoinder_affidavit');
    expect(screen.getByLabelText('Counter affidavit you are answering (optional)')).toBeTruthy();
    expect(screen.getByText('Paste the counter affidavit you are answering, and the bare facts as you have them. The interview follows.')).toBeTruthy();
  });

  it('names the paper being answered in Hindi', () => {
    pasteHi('replication');
    expect(screen.getByLabelText('जिस लिखित कथन या जवाब का उत्तर दिया जा रहा है (वैकल्पिक)')).toBeTruthy();
    expect(screen.getByText('जिस लिखित कथन या जवाब का उत्तर दिया जा रहा है उसे, और तथ्य जैसे आपके पास हैं, यहाँ चिपकाएँ। इसके बाद प्रश्न पूछे जाएँगे।')).toBeTruthy();
    cleanup();
    pasteHi('rejoinder');
    expect(screen.getByLabelText('जिस लिखित कथन या जवाब का उत्तर दिया जा रहा है (वैकल्पिक)')).toBeTruthy();
    cleanup();
    pasteHi('writ_rejoinder_affidavit');
    expect(screen.getByLabelText('जिस प्रति शपथपत्र का उत्तर दिया जा रहा है (वैकल्पिक)')).toBeTruthy();
    expect(screen.getByText('जिस प्रति शपथपत्र का उत्तर दिया जा रहा है उसे, और तथ्य जैसे आपके पास हैं, यहाँ चिपकाएँ। इसके बाद प्रश्न पूछे जाएँगे।')).toBeTruthy();
  });

  it('keeps the impugned order label for a first appeal', () => {
    paste('first_appeal');
    expect(screen.getByLabelText('Impugned order')).toBeTruthy();
    expect(screen.getByText('Paste the impugned order and the bare facts as you have them. The interview follows.')).toBeTruthy();
  });
});
