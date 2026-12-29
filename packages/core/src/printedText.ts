// The same test as paragraphPrints.ts, for callers that hold a text and not a paragraph: one rule decides what prints.
import { printsAfterCleanup } from './paragraphPrints';

export const showsText = (text: string): boolean => printsAfterCleanup(text);
