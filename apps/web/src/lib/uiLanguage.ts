// The chosen interface language, kept in the browser (piece N-11-web-settings). It is a display
// choice only: no account, nothing sent to the relay. Storage is touched inside load() and save()
// and nowhere else, so importing this module never reads it; a browser that denies storage starts
// in English and a failed save costs nothing but the choice for the next visit.
import type { UiLang } from '@arzi/core/signaturesNext';
import { UI_LANG_STORAGE_KEY } from '../contractNext';
import type { ApplyDocumentLang, CreateUiLanguageStore } from '../contractNext';

const DEFAULT_LANG: UiLang = 'en';

/** Only the two languages the interface is written in are accepted, exactly as saved. */
const parse = (saved: string | null): UiLang => (saved === 'en' || saved === 'hi' ? saved : DEFAULT_LANG);

export const createUiLanguageStore: CreateUiLanguageStore = (storage) => ({
  load: () => {
    if (storage === null) return DEFAULT_LANG;
    try {
      return parse(storage.getItem(UI_LANG_STORAGE_KEY));
    } catch {
      return DEFAULT_LANG;
    }
  },
  save: (lang) => {
    if (storage === null) return;
    try {
      storage.setItem(UI_LANG_STORAGE_KEY, lang);
    } catch {
      // Quota, private mode or a browser that refuses storage: the choice lasts for this page only.
    }
  },
});

/** Tells the browser which language the page is in, so a screen reader reads it and the line breaks as chosen. */
export const applyDocumentLang: ApplyDocumentLang = (doc, lang) => {
  doc.documentElement.lang = lang;
};
