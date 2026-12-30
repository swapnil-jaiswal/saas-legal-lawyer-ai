import { describe, expect, it } from 'vitest';
import { UI_CATALOGUE } from './i18n';
import { catalogueHindi, hindiHeading, hindiPartyLabel } from './hindiPrint';

describe('Hindi print words chosen strictly', () => {
  it('finds the Hindi heading when the template title has extra spaces or a full stop', () => {
    expect(hindiHeading('Brief  facts. ')).toBe('संक्षिप्त तथ्य');
  });

  it('keeps an English word out of the Hindi print words when its catalogue Hindi is not Devanagari', () => {
    expect(catalogueHindi('settings.lang.en')).toBeNull();
  });

  it('keeps a word English when two catalogue entries for it hold different Hindi', () => {
    const catalogue = UI_CATALOGUE as Record<string, { en: string; hi: string }>;
    const first = 'probe.word.one';
    const second = 'probe.word.two';
    catalogue[first] = { en: 'Probe word', hi: 'परीक्षण शब्द' };
    catalogue[second] = { en: 'Probe word', hi: 'दूसरा शब्द' };
    try {
      expect(hindiPartyLabel('Probe word')).toBeNull();
    } finally {
      delete catalogue[first];
      delete catalogue[second];
    }
  });

  it('gives Authorities one Hindi word, the one the tab carries', () => {
    expect(hindiPartyLabel('Authorities')).toBe('नज़ीरें');
  });

  it('keeps a heading English when its title and section id hold different Hindi', () => {
    const catalogue = UI_CATALOGUE as Record<string, { en: string; hi: string }>;
    const key = 'sections.title.probe_heading';
    catalogue[key] = { en: 'Probe heading', hi: 'परीक्षण शीर्षक' };
    try {
      expect(hindiHeading('Probe heading', 'facts')).toBeNull();
    } finally {
      delete catalogue[key];
    }
  });
});
