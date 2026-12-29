// The application a paper is filed with (Q15). Pure data: the main petition plus each application definition
// filed with the matter's own document type. Labels are read from the message catalogue by the screen.
import type { Annexure } from './matter'
import { ALL_DEFINITIONS } from './doctypes/index'
import type { DocTypeDefinition } from './doctype'
import { MAIN_PART_KEY } from './pdfJoinFormat'

const BASE_DOC_TYPE = 'petition'

const definitionOf = (docTypeId: string | undefined | null): DocTypeDefinition | null => {
  const id = typeof docTypeId === 'string' && docTypeId.trim() !== '' ? docTypeId : BASE_DOC_TYPE
  return ALL_DEFINITIONS.find((definition) => definition.id === id) ?? null
}

/** The ids the select offers: the main petition first, then each application filed with the matter. */
export const applicationIdsFor = (docTypeId?: string | null): readonly string[] => {
  const base = definitionOf(docTypeId)
  const ids: string[] = [MAIN_PART_KEY]
  if (base === null) return ids
  if (base.family === 'application') ids.push(base.id)
  for (const definition of ALL_DEFINITIONS) {
    if (definition.family !== 'application') continue
    // A paper on trial is not offered as another paper's application; its own draft still names it (above).
    if (definition.trial === true) continue
    // Every application that can be filed with a petition: the ones that name it as parent and the general
    // applications that name no parent at all (miscellaneous, condonation, early hearing, amendment, substitution).
    // An appeal takes the general applications too, so a late one can be filed with its condonation of delay.
    const filedWithBase = definition.parent === base.id
      || ((base.family === 'petition' || base.family === 'appeal') && definition.parent === null)
    if (!filedWithBase) continue
    if (!ids.includes(definition.id)) ids.push(definition.id)
  }
  return ids
}

/**
 * An application draft's own document and its affidavit belong to that application; every other draft, and an
 * annexure with no application in any export document, belongs to the main petition. The list and the PDF panel
 * both call this with the draft's document type.
 */
export const defaultApplicationFor = (docTypeId?: string | null): string => {
  const base = definitionOf(docTypeId)
  return base !== null && base.family === 'application' ? base.id : MAIN_PART_KEY
}

/**
 * True when the main part is the petition: in a petition's own draft, and in an application's draft, whose own document
 * stands under the application's name beside it. In every other draft (a notice, an appeal) it is that paper itself.
 */
export const mainPartIsPetition = (docTypeId?: string | null): boolean => {
  const base = definitionOf(docTypeId)
  return base === null || base.id === BASE_DOC_TYPE || base.family === 'application'
}

/** The stored application, trimmed, or nothing when it is absent, blank or not text. */
export const normalizeApplication = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/** The application a paper is actually filed with: an old or unknown paper falls back to the draft default. */
export const effectiveApplication = (value: unknown, docTypeId?: string | null): string => {
  const named = normalizeApplication(value)
  if (named !== undefined && applicationIdsFor(docTypeId).includes(named)) return named
  return defaultApplicationFor(docTypeId)
}

/**
 * The application an annexure names for this draft, or nothing when it names none that this draft offers. An annexure
 * with nothing here has no application of its own (pdfJoinPlan.ts files it with the main document).
 */
export const storedApplicationFor = (value: unknown, docTypeId?: string | null): string | undefined => {
  const named = normalizeApplication(value)
  return named !== undefined && applicationIdsFor(docTypeId).includes(named) ? named : undefined
}

/**
 * A copy of the annexure with the chosen application. A choice equal to the inherited default removes the field,
 * so an old draft and a default choice store exactly what they stored before.
 */
export const withAnnexureApplication = (
  annexure: Annexure, application: unknown, fallback: string = MAIN_PART_KEY,
): Annexure => {
  const next: Annexure = { ...annexure }
  const chosen = normalizeApplication(application) ?? fallback
  if (chosen === fallback) delete next.application
  else next.application = chosen
  return next
}
