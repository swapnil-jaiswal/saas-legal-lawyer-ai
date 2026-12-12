// Stage-3 stubs (no callers yet). Each contract line is kept word for word as an overload signature.
import type { IsoDate, IsoDateTime } from './types';
// Four separate checks, never folded into one status. A service error is lookup_failed, never not_found.
export type IdentityCheck = 'found' | 'details_differ' | 'not_found' | 'lookup_failed';
export type QuotationCheck = 'exact' | 'differs' | 'not_checked' | 'not_applicable';   // not_applicable: no quotation
export type SupportCheck = 'supported' | 'unsupported' | 'not_checked';
export type LaterTreatmentCheck = 'not_checked';   // the app never checks later treatment
export interface CitationChecks { identity: IdentityCheck; quotation: QuotationCheck; support: SupportCheck; laterTreatment: LaterTreatmentCheck }
export interface Authority { id: string; ikDocId: string; title: string; citation: string; court: string; date: IsoDate | null; fetchedAt: IsoDateTime }
// A citation pattern found in text. It does not say which authority it is; resolveAuthorities does that.
export interface CitationMatch { text: string; start: number; end: number }
export interface ResolvedCitation { match: CitationMatch; authorityId: string | null }   // null: not on the list
// The advocate's confirmation of one proposition and passage pair in one paragraph. It holds no citation text. It
// lapses when paragraphHash, propositionHash or passageHash no longer equals the stored one, or when ikDocId no longer
// equals the ikDocId of the authority with that authorityId. Hashes are SHA-256, hex, of NFC text with runs of whitespace made one
// space and trimmed. paragraphHash is taken over the paragraph text before paragraph numbers are put in (the
// unnumbered source text, as given to numberParagraphs); propositionHash is taken over the same unnumbered source
// form. In the paragraph and in the proposition a cross-reference is
// hashed by the stable id of the paragraph it points to, never by its displayed number or that paragraph's text.
// So renumbering alone never lapses a confirmation, and pointing a reference at another paragraph does.
// propositionHash: the sentence or span stating the proposition; passageHash: the matched passage of the authority.
export interface CitationConfirmation { paragraphId: string; authorityId: string; ikDocId: string; confirmedAt: IsoDateTime;
  paragraphHash: string; propositionHash: string; passageHash: string }
export function findCitations(text: string): CitationMatch[];
export function findCitations(): CitationMatch[] { throw new Error("not built yet"); }
export function resolveAuthorities(matches: CitationMatch[], list: Authority[]): ResolvedCitation[];
export function resolveAuthorities(): ResolvedCitation[] { throw new Error("not built yet"); }
export function blockUnlisted(text: string, list: Authority[]): { blocked: CitationMatch[] };
export function blockUnlisted(): { blocked: CitationMatch[] } { throw new Error("not built yet"); }
export function compareQuotation(quote: string, source: string): { exact: boolean; firstDifferenceAt: number | null };
export function compareQuotation(): { exact: boolean; firstDifferenceAt: number | null } { throw new Error("not built yet"); }
export function parseIndianKanoonUrl(url: string): { docId: string } | null;
export function parseIndianKanoonUrl(): { docId: string } | null { throw new Error("not built yet"); }
