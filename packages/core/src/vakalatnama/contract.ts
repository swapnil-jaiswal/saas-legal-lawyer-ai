// The vakalatnama tool: a one-page authority from the client to the advocate, made from the open draft's own cause
// title, parties and advocate. No AI, no network. The wording is in wording.ts and is off until a lawyer confirms it.
import type { CaseDocument } from '../document'
import type { CourtTemplateV1 } from '../courtFormat'
import type { DocumentId, MatterBodyV1 } from '../matter'
import type { BuildCaseDocumentFn, BuildPartFn } from '../signatures45'

/** What the advocate says about a client who signs: an adult who signs personally, a minor who needs a guardian or
 * next friend, or not answered. An understood age only sets the starting choice; the stored choice decides. */
export type VakalatnamaClientKind = 'adult' | 'minor' | 'not_answered'

/**
 * What the advocate typed or ticked. Kept in matter.fieldValues under FIELD_PREFIX, so it is saved and synced with the
 * draft like the other typed particulars. It is never part of an AI request and never prints in another paper.
 */
export interface VakalatnamaFields {
  /** Ids of the parties who sign, in the order of the party register. An id the register no longer holds is ignored. */
  clients: readonly string[]
  /** One advocate a line, as the advocate wants it printed, for example "Name, enrolment number". */
  advocates: string
  /** The advocate's address for service, mobile number and e-mail. */
  address: string
  mobile: string
  email: string
  /** The person who signs for a company or an office, with the designation. Blank for a person who signs alone. */
  signatory: string
  /** The one client the signatory signs for, or '' when none is chosen. Only a ticked client is held. */
  signatoryFor: string
  place: string
  /** A real calendar date (YYYY-MM-DD) or '' for a blank to fill in by hand. */
  date: string
  /** Extra powers. Both start off: each prints only when ticked. */
  settle: boolean
  money: boolean
  /** A line for a witness who saw the client sign. */
  witness: boolean
  /** The advocate's choice for each client who signs, by party id. A client with no entry starts from the age. */
  clientKinds: Readonly<Record<string, VakalatnamaClientKind>>
}

export const FIELD_PREFIX = 'vakalatnama.'

/** Reads the stored fields; a field never stored starts from the draft (see vakalatnamaFields.ts). */
export type ReadVakalatnamaFieldsFn = (matter: MatterBodyV1) => VakalatnamaFields
/** The new fieldValues with one field written. Never changes the matter it was given and keeps every other key. */
export type WriteVakalatnamaFieldFn = <K extends keyof VakalatnamaFields>(matter: MatterBodyV1, key: K,
  value: VakalatnamaFields[K]) => Record<string, string>

/**
 * What is still blank. The paper can be saved all the same: a blank prints as a line to fill in by hand. 'signatory_for'
 * is no blank line: a signatory with no client chosen prints nothing, so the panel says so in a sentence of its own.
 * 'guardian' is no blank line either: a ticked minor with no signatory typed for them prints "through" and a blank; the
 * panel says so in a sentence for each minor.
 */
export type VakalatnamaGap = 'court' | 'bench' | 'case_number' | 'clients' | 'advocates' | 'address' | 'mobile' | 'place' | 'date' | 'signatory_for' | 'guardian' | 'age_unknown' | 'client_unanswered' | 'client_age_conflict'
/** What the paper is built from, so the gaps name the same lines the paper prints. */
export interface VakalatnamaGapsContext {
  /** The document the paper is built for; absent reads the draft's own type. */
  document?: DocumentId
  /** The resolved court template the paper is built from; absent resolves the draft's template id. */
  template?: CourtTemplateV1
}
export type VakalatnamaGapsFn = (matter: MatterBodyV1, fields: VakalatnamaFields, context?: VakalatnamaGapsContext) => VakalatnamaGap[]

export type BuildVakalatnamaFn = (build: Parameters<BuildCaseDocumentFn>[0], fields: VakalatnamaFields,
  part: BuildPartFn) => CaseDocument
