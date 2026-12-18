// The line shown when /v1/me switches dictation off while the bar still holds text or gaps (R3 NEW-1, OP M3).
// Kept beside the bar rather than in packages/core/src/i18n-areas/dictation.ts because that catalogue file is not
// this piece's to edit in this round; fold it in as 'dictation.bar.switched_off' when that file next opens.
export const dictationSwitchedOffLine = (uiLang: string): string =>
  uiLang === 'hi' ? 'बोलकर लिखना बंद है।' : 'Dictation is switched off.'
