// The English catalogue for the component tests of this folder.
import { translate } from '@arzi/core/i18n';
import type { T } from '../../contractNext';

export const t: T = ((key: string, params?: Record<string, string>) => translate('en', key, params)) as T;
