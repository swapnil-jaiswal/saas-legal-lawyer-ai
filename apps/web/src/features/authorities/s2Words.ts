// S2 screens read their own words here first, so they work before the wiring piece merges s2CiteWords into the
// catalogue, and exactly the same after it. Not a stub: the wiring piece leaves it as it is.
import { useCallback } from 'react';
import { translate } from '@arzi/core/i18n';
import { s2CiteWords } from '@arzi/core/i18n-areas/s2cite';
import type { T } from '../../contractNext';
import { useUiLang } from '../../i18n/language';

const fill = (text: string, params?: Record<string, string | number>): string =>
  params === undefined ? text : text.replace(/\{(\w+)\}/g, (whole, name: string) =>
    (params[name] === undefined ? whole : String(params[name])));

export const useS2T = (): T => {
  const lang = useUiLang();
  return useCallback<T>((key, params) => {
    const own = s2CiteWords[key];
    return own === undefined ? translate(lang, key, params) : fill(own[lang], params);
  }, [lang]);
};
