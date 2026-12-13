// The interface language for every screen below the provider. Without a provider a screen reads in English, so a
// screen can be shown on its own.
import { createContext, useCallback, useContext } from 'react';
import { translate } from '@arzi/core/i18n';
import { messageIn } from '@arzi/core/messages';
import type { MessageKey } from '@arzi/core/signatures45';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { T } from '../contractNext';

export const UiLangContext = createContext<UiLang>('en');
export const UiLangProvider = UiLangContext.Provider;

/** The language the interface is read in. Never the language a draft is written in. */
export const useUiLang = (): UiLang => useContext(UiLangContext);

/** The words of the catalogue in the interface language. */
export const useT = (): T => {
  const lang = useUiLang();
  return useCallback<T>((key, params) => translate(lang, key, params), [lang]);
};

/** The fixed messages of the core (messages.ts) in the interface language. */
export const useMessage = (): ((key: MessageKey) => string) => {
  const lang = useUiLang();
  return useCallback((key: MessageKey) => messageIn(lang, key), [lang]);
};
