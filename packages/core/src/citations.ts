// Stage-2 stubs. Each contract line is kept word for word as an overload signature.
import type { IsoDate, IsoDateTime } from './types';
export type CitationStatus = 'found' | 'found_details_differ' | 'found_passage_unsupported' | 'not_found';
export interface Authority { id: string; ikDocId: string; title: string; citation: string; court: string; date: IsoDate | null; fetchedAt: IsoDateTime }
export interface CitationMatch { text: string; start: number; end: number; authorityId: string | null }
export function findCitations(text: string): CitationMatch[];
export function findCitations(): CitationMatch[] { throw new Error("not built yet"); }
export function blockUnlisted(text: string, list: Authority[]): { blocked: CitationMatch[] };
export function blockUnlisted(): { blocked: CitationMatch[] } { throw new Error("not built yet"); }
export function compareQuotation(quote: string, source: string): { exact: boolean; firstDifferenceAt: number | null };
export function compareQuotation(): { exact: boolean; firstDifferenceAt: number | null } { throw new Error("not built yet"); }
export function parseIndianKanoonUrl(url: string): { docId: string } | null;
export function parseIndianKanoonUrl(): { docId: string } | null { throw new Error("not built yet"); }
