// The language settings card holds the interface language, the draft language, the numbers option and the personal
// dictation words: it is not named "Draft language" to a screen reader.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';
import { LanguageSettings } from './LanguageSettings';

const t: T = (key, params) => translate('en', key, params);

describe('LanguageSettings spoken name', () => {
  it('does not name the whole language card Draft language', () => {
    render(
      <LanguageSettings t={t} uiLang="en" onUiLang={() => undefined} draftLanguage="en"
        onDraftLanguage={() => undefined} devanagariNumerals={false} onDevanagariNumerals={() => undefined} />,
    );
    expect(screen.queryByRole('region', { name: translate('en', 'settings.draft_language') })).toBeNull();
    expect(screen.getByRole('radiogroup', { name: translate('en', 'settings.ui_language') })).toBeInTheDocument();
  });
});
