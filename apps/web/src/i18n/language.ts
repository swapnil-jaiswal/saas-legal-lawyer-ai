// The interface language for every screen below the provider. Without a provider a screen reads in English, so a
// screen can be shown on its own.
import { createContext, useCallback, useContext } from 'react';
import { UI_CATALOGUE, translate } from '@arzi/core/i18n';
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

/**
 * The catalogue key of every English line the app already holds. A hook keeps its words in English, one sentence per
 * failure, and a screen shows them through this table, so the hook carries no language of its own and a test that asks
 * a hook for its words still reads English. The first key of a line wins; two keys with one English line read alike.
 */
const KEY_OF_ENGLISH: ReadonlyMap<string, string> = new Map(
  Object.entries(UI_CATALOGUE).flatMap(([key, entry]) => (entry === undefined ? [] : [[entry.en, key] as const])),
);

/** One English line the app holds, in the interface language: itself when the catalogue does not know it. */
export const showInLang = (t: T, text: string): string => {
  const key = KEY_OF_ENGLISH.get(text);
  return key === undefined ? text : t(key);
};

