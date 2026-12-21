// Piece S3B-1 (core plan): the stored settings of a filing, the filing order and the page each part starts on.
// Pure: no I/O, no clock, no ids, no pdf library. Contract and decisions: pdfJoinFormat.ts.
//
// A record that arrives from storage is data, so every key is guarded, as in matterOps.ts and pageSets.ts: the three
// names below are never read through and never written as a property. Nothing here throws on damaged input: a value
// of the wrong type is dropped on its own and the rest of the record is kept, so a damaged filing never blocks a draft
// from opening or from its Word download.
import {
  DRAFT_FILING_KEY, FILING_KIND, FILING_LIMITS, FILING_VERSION, MAIN_PART_KEY, NUMBER_PLACES, PRINCIPAL_PAPER_PREFIX,
} from './pdfJoinFormat'
import type {
  Bookmark, BookmarksOfFn, DefaultFilingSettingsFn, FilingPlan, FilingRowInput, FilingSettings,
  ImpugnedPlacement, MissingPart, MoveFilingPartFn, NumberPlace, ParseFilingSettingsFn, PlanRow, PrintedNumberFn,
  ReadFilingSettingsFn, WithFilingSettingsFn,
} from './pdfJoinFormat'
import type { Annexure, MatterBodyV1 } from './matter'
import { suggestedAnnexuresFor } from './doctypes/appeals'
import { ALL_DEFINITIONS } from './doctypes/index'
import { effectiveApplication } from './filingApplications'


/** True for the four appeals: the advocate must tick which annexure is the impugned order or decree. */
export const requiresImpugnedAnnexure = (document: string): boolean => suggestedAnnexuresFor(document).length > 0

/** The annexures the advocate ticked as the impugned order or decree, in list order. Empty for any other document,
 *  and for an appeal with no tick (an old draft): the description is never read to guess one. */
export const impugnedAnnexuresOf = <A extends { id: string; impugned?: boolean }>(document: string, annexures: readonly A[]): readonly A[] =>
  requiresImpugnedAnnexure(document) ? annexures.filter((annexure) => annexure.impugned === true) : []

/** THE rule for the annexures of a file, read by the index, the printed texts, the export gate and the PDF panel.
 *  Every annexure is listed and none is dropped. An appeal lists the ticked impugned order or decree first, then the
 *  others in their own order; any other document lists them as entered. */
export const listedAnnexures = <A extends { id: string; impugned?: boolean }>(document: string, annexures: readonly A[]): readonly A[] => {
  const ticked = impugnedAnnexuresOf(document, annexures)
  if (ticked.length === 0) return annexures
  return [...ticked, ...annexures.filter((annexure) => annexure.impugned !== true)]
}

/** The annexures in the order the PDF panel files them: the saved order first (an id it does not hold, or one named
 *  twice, is skipped), then every annexure the saved order does not name, in list order. The appeals' rule then moves
 *  the ticked impugned order or decree first, exactly as listedAnnexures does. The index and the PDF both call this. */
export const orderedAnnexures = <A extends { id: string; impugned?: boolean }>(document: string, annexures: readonly A[], savedOrder: readonly string[]): readonly A[] => {
  const byId = new Map(annexures.map((annexure) => [annexure.id, annexure] as const))
  const named: A[] = []
  const namedIds = new Set<string>()
  for (const id of savedOrder) {
    const annexure = byId.get(id)
    if (annexure === undefined || namedIds.has(id)) continue
    namedIds.add(id)
    named.push(annexure)
  }
  return listedAnnexures(document, [...named, ...annexures.filter((annexure) => !namedIds.has(annexure.id))])
}

// -- small readers ----------------------------------------------------------------------------------------------
const GUARDED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype'])

/** Every key the stored record may hold. A key this list does not name is dropped and counted. */
const SETTING_KEYS: ReadonlySet<string> = new Set<string>([
  'kind', 'version', 'order', 'oneFile', 'onePerApplication', 'mainApplication', 'paperApplications', 'bookmarks',
  'pageNumbers', 'numberPlace', 'numberStart', 'labelAnnexures', 'checkPaper', 'sizeLimitMb',
])

const KNOWN_APPLICATIONS: ReadonlySet<string> = new Set(ALL_DEFINITIONS
  .filter((definition) => definition.family === 'application')
  .map((definition) => definition.id))

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const has = (record: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(record, key)

const readField = (record: Record<string, unknown>, key: string): unknown =>
  GUARDED_KEYS.has(key) || !has(record, key) ? undefined : record[key]

/** Damaged values dropped by one read, counted so the panel can say how much of the record it could not use. */
interface Tally { dropped: number }

const isWholeIn = (value: unknown, limit: { min: number; max: number }): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= limit.min && value <= limit.max

const isNumberPlace = (value: unknown): value is NumberPlace =>
  typeof value === 'string' && (NUMBER_PLACES as readonly string[]).includes(value)

/**
 * An order entry is an annexure id: a non-empty name that is not one of the three guarded keys, because an order
 * entry reaches stored data and is used as a map key on the way to the plan.
 */
const isOrderId = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && !GUARDED_KEYS.has(value)

const readBoolean = (record: Record<string, unknown>, key: string, fallback: boolean, tally: Tally): boolean => {
  const value = readField(record, key)
  if (value === undefined) return fallback
  if (typeof value === 'boolean') return value
  tally.dropped += 1
  return fallback
}

const readWholeNumber = (record: Record<string, unknown>, key: 'numberStart',
  fallback: number, tally: Tally): number => {
  const value = readField(record, key)
  if (value === undefined) return fallback
  if (isWholeIn(value, FILING_LIMITS[key])) return value
  tally.dropped += 1
  return fallback
}

const readNumberPlace = (record: Record<string, unknown>, fallback: NumberPlace, tally: Tally): NumberPlace => {
  const value = readField(record, 'numberPlace')
  if (value === undefined) return fallback
  if (isNumberPlace(value)) return value
  tally.dropped += 1
  return fallback
}

/** null is a value here: no limit. Anything else outside the range, or not a whole MB, is dropped. */
const readSizeLimit = (record: Record<string, unknown>, tally: Tally): number | null => {
  const value = readField(record, 'sizeLimitMb')
  if (value === undefined || value === null) return null
  if (isWholeIn(value, FILING_LIMITS.sizeLimitMb)) return value
  tally.dropped += 1
  return null
}

/**
 * The chosen order, kept like every other value: an entry that is not an id, an entry already named and an entry
 * past the bound are dropped one by one and counted, so a damaged list never costs the record its other settings.
 */
const readOrder = (record: Record<string, unknown>, tally: Tally): string[] => {
  const raw = readField(record, 'order')
  if (raw === undefined) return []
  if (!Array.isArray(raw)) {
    tally.dropped += 1
    return []
  }
  const kept: string[] = []
  const seen = new Set<string>()
  for (const entry of raw) {
    if (!isOrderId(entry) || seen.has(entry) || kept.length >= FILING_LIMITS.order.max) {
      tally.dropped += 1
      continue
    }
    seen.add(entry)
    kept.push(entry)
  }
  return kept
}

/** Added application papers: known application ids, each kept once. A damaged entry is dropped on its own. */
const readPaperApplications = (record: Record<string, unknown>, tally: Tally): string[] | undefined => {
  const raw = readField(record, 'paperApplications')
  if (raw === undefined) return undefined
  if (!Array.isArray(raw)) {
    tally.dropped += 1
    return undefined
  }
  const kept: string[] = []
  const seen = new Set<string>()
  for (const entry of raw) {
    if (typeof entry !== 'string') {
      tally.dropped += 1
      continue
    }
    const name = entry.trim()
    if (name === '' || GUARDED_KEYS.has(name) || !KNOWN_APPLICATIONS.has(name) || seen.has(name)
      || kept.length >= FILING_LIMITS.parts.max) {
      tally.dropped += 1
      continue
    }
    seen.add(name)
    kept.push(name)
  }
  return kept
}

// -- the defaults and the tolerant read -------------------------------------------------------------------------

export const defaultFilingSettings: DefaultFilingSettingsFn = () => ({
  kind: FILING_KIND, version: FILING_VERSION, order: [], oneFile: true, onePerApplication: false, bookmarks: true,
  pageNumbers: true, numberPlace: 'bottom_centre', numberStart: 1, labelAnnexures: true, checkPaper: true,
  sizeLimitMb: null,
})

export const parseFilingSettings: ParseFilingSettingsFn = (raw) => {
  // A record of another kind or version is not this record at all: the panel starts at the defaults. Nothing is
  // counted, because nothing in it was a value of this record.
  if (!isRecord(raw)
    || readField(raw, 'kind') !== FILING_KIND
    || readField(raw, 'version') !== FILING_VERSION) {
    return { settings: defaultFilingSettings(), dropped: 0 }
  }
  const tally: Tally = { dropped: 0 }
  // A key this build does not know is dropped and counted, never kept: an unknown setting is not one the screen asks.
  for (const key of Object.keys(raw)) if (!SETTING_KEYS.has(key)) tally.dropped += 1
  const defaults = defaultFilingSettings()
  const readOneFile = readBoolean(raw, 'oneFile', defaults.oneFile, tally)
  const onePerApplication = readBoolean(raw, 'onePerApplication', defaults.onePerApplication, tally)
  // Exactly two filing modes: one joined PDF, or one PDF per application. A stored both-off record (the old
  // checkbox state) reads as the single joined PDF, never as an unlabelled file-per-input third mode.
  const oneFile = onePerApplication ? readOneFile : true
  const settings: FilingSettings = {
    kind: FILING_KIND,
    version: FILING_VERSION,
    order: readOrder(raw, tally),
    oneFile,
    onePerApplication,
    bookmarks: readBoolean(raw, 'bookmarks', defaults.bookmarks, tally),
    pageNumbers: readBoolean(raw, 'pageNumbers', defaults.pageNumbers, tally),
    numberPlace: readNumberPlace(raw, defaults.numberPlace, tally),
    numberStart: readWholeNumber(raw, 'numberStart', defaults.numberStart, tally),
    labelAnnexures: readBoolean(raw, 'labelAnnexures', defaults.labelAnnexures, tally),
    checkPaper: readBoolean(raw, 'checkPaper', defaults.checkPaper, tally),
    sizeLimitMb: readSizeLimit(raw, tally),
  }
  // The main part's application is kept only when stored: an older record keeps its exact shape and an invalid value
  // is dropped on its own.
  const mainApplication = readField(raw, 'mainApplication')
  if (mainApplication !== undefined) {
    const named = typeof mainApplication === 'string' ? mainApplication.trim() : ''
    if (named !== '' && !GUARDED_KEYS.has(named)) settings.mainApplication = named
    else tally.dropped += 1
  }
  const paperApplications = readPaperApplications(raw, tally)
  if (paperApplications !== undefined && paperApplications.length > 0) settings.paperApplications = paperApplications
  return { settings, dropped: tally.dropped }
}

export const readFilingSettings: ReadFilingSettingsFn = (matter) => {
  const body = matter as unknown as Record<string, unknown>
  const raw = isRecord(body) ? readField(body, DRAFT_FILING_KEY) : undefined
  if (!isRecord(raw)) return null
  // Anything but this build's record reads as none at all: the panel starts at the defaults, and the draft opens.
  if (readField(raw, 'kind') !== FILING_KIND || readField(raw, 'version') !== FILING_VERSION) return null
  return parseFilingSettings(raw).settings
}

/** A fresh record of the contract keys only, so a caller object is never stored and a later edit of it reaches nothing. */
const storedRecord = (settings: FilingSettings): FilingSettings => {
  const read = parseFilingSettings({ ...settings, kind: FILING_KIND, version: FILING_VERSION }).settings
  return {
    kind: FILING_KIND,
    version: FILING_VERSION,
    order: [...read.order],
    oneFile: read.oneFile,
    onePerApplication: read.onePerApplication,
    ...(read.mainApplication === undefined ? {} : { mainApplication: read.mainApplication }),
    ...(read.paperApplications === undefined || read.paperApplications.length === 0
      ? {} : { paperApplications: [...read.paperApplications] }),
    bookmarks: read.bookmarks,
    pageNumbers: read.pageNumbers,
    numberPlace: read.numberPlace,
    numberStart: read.numberStart,
    labelAnnexures: read.labelAnnexures,
    checkPaper: read.checkPaper,
    sizeLimitMb: read.sizeLimitMb,
  }
}

export const withFilingSettings: WithFilingSettingsFn = (matter, settings) => {
  const body = { ...(matter as unknown as Record<string, unknown>) } as unknown as MatterBodyV1 & Record<string, unknown>
  if (settings === null) {
    delete body[DRAFT_FILING_KEY]
    return body
  }
  body[DRAFT_FILING_KEY] = storedRecord(settings)
  return body
}

// -- the plan ---------------------------------------------------------------------------------------------------

/** A page count or a size that is not a positive whole number is damage: it counts for nothing and never as NaN. */
const wholeOrNothing = (value: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0

const isMainRow = (row: FilingRowInput): boolean => row.kind === 'main' || row.key === MAIN_PART_KEY

/** A principal paper: the application document of one application other than the main petition, keyed by its prefix. */
const isPrincipalRow = (row: FilingRowInput): boolean =>
  row.kind === 'main' && typeof row.key === 'string' && row.key.startsWith(PRINCIPAL_PAPER_PREFIX)

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

/** The application a row names, or the one it inherits when the name is missing, blank or not text. */
const applicationOf = (value: unknown, fallback: string): string => {
  if (typeof value !== 'string') return fallback
  const name = value.trim()
  return name !== '' ? name : fallback
}

/** An annexure's id from stored data: a non-empty name, or nothing at all when the entry is damaged. */
const idOf = (value: unknown): string | null =>
  isRecord(value) && typeof value.id === 'string' && value.id !== '' ? value.id : null

export const planFiling = (
  rows: readonly FilingRowInput[], annexures: readonly Annexure[], settings: FilingSettings, document = 'petition',
): FilingPlan => {
  const givenRows: readonly FilingRowInput[] = Array.isArray(rows) ? rows : []
  const givenAnnexures: readonly Annexure[] = Array.isArray(annexures) ? annexures : []

  // The annexures of this draft, in list order, told apart by id. A second annexure with the id of the first is the
  // same paper as far as a filing goes, so the first one names it.
  const byId = new Map<string, Annexure>()
  const listOrder: string[] = []
  for (const annexure of givenAnnexures) {
    const id = idOf(annexure)
    if (id === null || byId.has(id)) continue
    byId.set(id, annexure)
    listOrder.push(id)
  }

  // The main part is the document and is never reordered; an order entry for it is ignored, and a second file given
  // for the main part is not filed, because a filing holds one document.
  const mainRow = givenRows.find((row) => isRecord(row) && isMainRow(row) && !isPrincipalRow(row))

  // One file per annexure: the first file given for an id is the one filed, and a file that names no annexure of
  // this draft is reported and never filed under a name the advocate did not choose.
  const fileOf = new Map<string, FilingRowInput>()
  const unmatched: string[] = []
  for (const row of givenRows) {
    if (!isRecord(row) || isMainRow(row)) continue
    const annexureId = row.annexureId
    if (typeof annexureId !== 'string' || annexureId === '' || !byId.has(annexureId)) {
      unmatched.push(textOf(row.key))
      continue
    }
    if (fileOf.has(annexureId)) continue
    fileOf.set(annexureId, row)
  }

  // The chosen order first, then every annexure it does not name yet in list order, so a new annexure is filed
  // without disturbing the rest and an id that is no longer here is ignored.
  const storedOrder: readonly unknown[] = isRecord(settings) && Array.isArray(settings.order) ? settings.order : []
  const savedOrder: string[] = storedOrder.filter((id): id is string => typeof id === 'string')
  const listed = orderedAnnexures(document, listOrder.map((id) => byId.get(id)!), savedOrder)
  const order: string[] = listed.map((annexure) => annexure.id).filter((id) => fileOf.has(id))

  let page = 1
  const planned: PlanRow[] = []
  const mainApplication = mainRow === undefined ? MAIN_PART_KEY : applicationOf(mainRow.application, MAIN_PART_KEY)

  // Each other application's principal paper: its own file, the first one given per application. A paper for the main
  // application, or one with no application, is not a packet and is ignored.
  const paperOf = new Map<string, FilingRowInput>()
  for (const row of givenRows) {
    if (!isRecord(row) || !isPrincipalRow(row)) continue
    const application = applicationOf(row.application, '')
    if (application === '' || application === mainApplication || GUARDED_KEYS.has(application)
      || paperOf.has(application)) continue
    paperOf.set(application, row)
  }

  // An annexure keeps the application it names. It is filed in that application's packet only when the application
  // has its principal paper. An annexure that names none belongs to the main petition (MAIN_PART_KEY), never to the
  // application the main document happens to be filed with: the select on the screen shows Main petition for it, so
  // the plan files it there. An annexure that names another application with no principal paper goes with the main
  // document and is listed as unassigned, and an application with annexures but no paper is listed withoutPaper.
  const unassigned: string[] = []
  const withoutPaper: string[] = []
  const packetRows = new Map<string, { id: string; row: FilingRowInput }[]>()
  const packetOfRow = new Map<string, string>()
  const addToPacket = (application: string, id: string, row: FilingRowInput): void => {
    const held = packetRows.get(application)
    if (held === undefined) packetRows.set(application, [{ id, row }])
    else held.push({ id, row })
    packetOfRow.set(id, application)
  }
  const onePerApplication = isRecord(settings) && settings.onePerApplication === true
  for (const id of order) {
    const row = fileOf.get(id)
    if (row === undefined || !byId.has(id)) continue
    const given = applicationOf(row.application, '')
    const wanted = given === '' ? MAIN_PART_KEY : given
    if (wanted !== mainApplication && paperOf.has(wanted)) {
      addToPacket(wanted, id, row)
      continue
    }
    // In one PDF per application an explicit assignment is never moved to someone else's packet. With no
    // principal paper for that application the annexure keeps its own packet, which the check blocks until a
    // principal paper is attached or the advocate reassigns the annexure.
    if (onePerApplication && wanted !== MAIN_PART_KEY && wanted !== mainApplication) {
      addToPacket(wanted, id, row)
      if (!withoutPaper.includes(wanted)) withoutPaper.push(wanted)
      continue
    }
    if (given !== mainApplication) unassigned.push(id)
    if (given !== '' && wanted !== MAIN_PART_KEY && wanted !== mainApplication
      && !withoutPaper.includes(wanted)) withoutPaper.push(wanted)
    // The main petition is always its own packet (its annexures are unassigned); in a single joined PDF another
    // application with no principal paper goes with the main document, never as a packet of annexures alone.
    addToPacket(wanted === MAIN_PART_KEY ? MAIN_PART_KEY : mainApplication, id, row)
  }

  const place = (row: FilingRowInput, label: string | null, annexureId: string | null, application: string): void => {
    const pages = wholeOrNothing(row.pages)
    planned.push({
      key: textOf(row.key), kind: annexureId === null ? 'main' : 'annexure', label, title: textOf(row.title),
      annexureId, application, firstPage: page, pages, bytes: wholeOrNothing(row.bytes),
    })
    page += pages
  }
  const labelOf = (id: string, row: FilingRowInput): string | null => {
    const annexure = byId.get(id)
    return annexure !== undefined && typeof annexure.label === 'string' ? annexure.label : textOf(row.label) || null
  }
  if (mainRow !== undefined) place(mainRow, null, null, mainApplication)
  if (onePerApplication) {
    // One PDF per application: the flat order keeps each packet as a whole, the main document's packet first, then
    // each other packet (its principal paper, then its annexures in the shared order) in the order its first annexure
    // is filed, then a principal paper with no annexures. Packets are therefore contiguous and an output per
    // application is contiguous.
    const mainPacket = packetRows.get(mainApplication)
    if (mainPacket !== undefined) {
      for (const { id, row } of mainPacket) place(row, labelOf(id, row), id, mainApplication)
    }
    for (const [application, rows] of packetRows) {
      if (application === mainApplication) continue
      const paper = paperOf.get(application)
      if (paper !== undefined) place(paper, null, null, application)
      for (const { id, row } of rows) place(row, labelOf(id, row), id, application)
    }
    for (const [application, paper] of paperOf) {
      if (application === mainApplication || packetRows.has(application)) continue
      place(paper, null, null, application)
    }
  } else {
    // One joined PDF: the main document first, then every annexure in the shared order (orderedAnnexures, the same
    // annexure order the Word index prints, an appeal's ticked impugned order first) whatever application each names,
    // then the other applications' principal papers in the order of their first annexure in the shared order, then
    // the principal papers without annexures. Rows keep the application, unassigned and withoutPaper of the packet
    // rule, even though the flat order is not contiguous per packet.
    for (const id of order) {
      const row = fileOf.get(id)
      const application = packetOfRow.get(id)
      if (row === undefined || !byId.has(id) || application === undefined) continue
      place(row, labelOf(id, row), id, application)
    }
    const placedPapers = new Set<string>()
    for (const id of order) {
      const application = packetOfRow.get(id)
      if (application === undefined || application === mainApplication || placedPapers.has(application)) continue
      const paper = paperOf.get(application)
      if (paper === undefined) continue
      placedPapers.add(application)
      place(paper, null, null, application)
    }
    for (const [application, paper] of paperOf) {
      if (application === mainApplication || placedPapers.has(application)) continue
      placedPapers.add(application)
      place(paper, null, null, application)
    }
  }

  // The ticked impugned orders of an appeal, with the application packet each is planned in, even when no file is
  // chosen yet: the pure check and the panel both read this, so neither can miss a ticked order filed elsewhere.
  const impugnedOrders: ImpugnedPlacement[] = []
  if (requiresImpugnedAnnexure(document)) {
    const seenImpugned = new Set<string>()
    for (const ticked of impugnedAnnexuresOf(document, givenAnnexures)) {
      const id = idOf(ticked)
      if (id === null || seenImpugned.has(id)) continue
      seenImpugned.add(id)
      const annexure = byId.get(id) ?? ticked
      const row = fileOf.get(id)
      const rawApplication = typeof annexure.application === 'string' ? annexure.application : undefined
      const resolved = effectiveApplication(rawApplication, document)
      const given = row !== undefined
        ? applicationOf(row.application, '')
        : (resolved === MAIN_PART_KEY ? '' : resolved)
      const wanted = given === '' ? MAIN_PART_KEY : given
      // The packet named by the paper's own assignment, which is the same rule the panel reads; a ticked order
      // assigned to another application is blocked even before that application has its own paper.
      const packet = wanted
      const label = textOf(annexure.label).trim()
      const own = textOf(annexure.description).trim()
      const name = label !== '' && own !== '' ? `${label} ${own}` : label || own
      impugnedOrders.push({ annexureId: id, name, application: packet })
    }
  }

  const missing: MissingPart[] = []
  for (const id of listOrder) {
    if (fileOf.has(id)) continue
    const annexure = byId.get(id)
    if (annexure === undefined) continue
    missing.push({ annexureId: id, label: textOf(annexure.label), description: textOf(annexure.description) })
  }

  const planSettings = parseFilingSettings(isRecord(settings)
    ? { ...settings, kind: FILING_KIND, version: FILING_VERSION }
    : settings).settings

  return {
    rows: planned,
    missing,
    unmatched,
    unassigned,
    withoutPaper,
    ...(requiresImpugnedAnnexure(document) ? { impugnedOrders } : {}),
    totalPages: page - 1,
    totalBytes: planned.reduce((sum, row) => sum + row.bytes, 0),
    settings: planSettings,
  }
}

// -- one PDF per application ------------------------------------------------------------------------------------

/** The application a plan row belongs to. Absence, a blank name or a damaged one is the main petition. */
export const applicationOfPlanRow = (row: unknown): string => {
  if (!isRecord(row)) return MAIN_PART_KEY
  return applicationOf(row.application, MAIN_PART_KEY)
}

/**
 * Splits a plan into one filing per application, in the order each application first appears. Every input row lands
 * in exactly one output, and each output counts its pages from one, so its bookmarks and page numbers start fresh.
 * The settings are a copy per output, and nothing in the plan given is changed.
 */
export const planApplicationOutputs = (plan: FilingPlan): readonly FilingPlan[] => {
  if (!isRecord(plan) || !Array.isArray(plan.rows)) return []
  const settings = parseFilingSettings(isRecord(plan.settings)
    ? { ...plan.settings, kind: FILING_KIND, version: FILING_VERSION }
    : plan.settings).settings
  const groups = new Map<string, PlanRow[]>()
  for (const raw of plan.rows as readonly unknown[]) {
    if (!isRecord(raw)) continue
    const application = applicationOfPlanRow(raw)
    const row: PlanRow = {
      key: textOf(raw.key),
      kind: raw.kind === 'annexure' ? 'annexure' : 'main',
      label: typeof raw.label === 'string' ? raw.label : null,
      title: textOf(raw.title),
      annexureId: typeof raw.annexureId === 'string' ? raw.annexureId : null,
      application,
      firstPage: 1,
      pages: wholeOrNothing(typeof raw.pages === 'number' ? raw.pages : 0),
      bytes: wholeOrNothing(typeof raw.bytes === 'number' ? raw.bytes : 0),
    }
    const group = groups.get(application)
    if (group === undefined) groups.set(application, [row])
    else group.push(row)
  }
  const outputs: FilingPlan[] = []
  for (const [application, group] of groups) {
    // A single joined PDF in one-file mode interleaves packets, so a group gathered from its rows may hold an
    // annexure before its principal paper. Each output is still one application's packet: its principal paper first,
    // then its annexures in the order they appeared.
    const orderedGroup = [...group.filter((row) => row.kind === 'main'), ...group.filter((row) => row.kind === 'annexure')]
    let page = 1
    const rows = orderedGroup.map((row) => {
      const placed: PlanRow = { ...row, application, firstPage: page }
      page += row.pages
      return placed
    })
    outputs.push({
      rows,
      missing: [],
      unmatched: [],
      // Each output is one application's file; the unassigned list belongs to the whole filing plan (planFiling).
      unassigned: [],
      withoutPaper: [],
      ...(Array.isArray(plan.impugnedOrders)
        ? { impugnedOrders: plan.impugnedOrders.filter((one) => one.application === application) }
        : {}),
      totalPages: page - 1,
      totalBytes: rows.reduce((sum, row) => sum + row.bytes, 0),
      settings: parseFilingSettings({ ...settings, kind: FILING_KIND, version: FILING_VERSION }).settings,
    })
  }
  return outputs
}

// -- moving one part ---------------------------------------------------------------------------------------------
export const moveFilingPart: MoveFilingPartFn = (settings, currentOrder, from, to) => {
  // The order the caller holds is the one moved, and it is copied: an out of range or still move returns it as it is,
  // so a part added since the last move is never lost.
  const order = Array.isArray(currentOrder) ? [...currentOrder] : []
  const inRange = Number.isInteger(from) && Number.isInteger(to)
    && from >= 0 && to >= 0 && from < order.length && to < order.length
  if (inRange && from !== to) {
    const moved = order.splice(from, 1)
    if (moved.length === 1) order.splice(to, 0, moved[0] as string)
  }
  return { ...settings, order }
}

// -- the printed number ------------------------------------------------------------------------------------------

export const printedNumber: PrintedNumberFn = (page, settings) => {
  // Off, or a setting this build cannot trust, prints nothing: a number the advocate did not choose is worse than none.
  if (!isRecord(settings) || settings.pageNumbers !== true) return null
  if (!Number.isInteger(page) || page < 1) return null
  const start = isWholeIn(settings.numberStart, FILING_LIMITS.numberStart)
    ? settings.numberStart
    : defaultFilingSettings().numberStart
  return String(start + page - 1)
}

// -- the bookmarks -----------------------------------------------------------------------------------------------

/** The part's own data: the document's name, or the annexure's label and its description. Never a word made up here. */
const bookmarkTitle = (row: PlanRow): string => {
  const title = textOf(row.title).trim()
  if (row.kind === 'main') return title !== '' ? title : textOf(row.key)
  const label = textOf(row.label).trim()
  if (label !== '' && title !== '') return `${label} ${title}`
  if (label !== '') return label
  return title !== '' ? title : textOf(row.key)
}

export const bookmarksOf: BookmarksOfFn = (plan) => {
  // The setting the contract names: bookmarks off means none, and the joiner is told so here rather than twice.
  if (!isRecord(plan) || !isRecord(plan.settings) || plan.settings.bookmarks !== true) return []
  const rows: readonly PlanRow[] = Array.isArray(plan.rows) ? plan.rows : []
  const bookmarks: Bookmark[] = []
  for (const row of rows) {
    // A part with no page of its own has no page to open at, so it holds no bookmark.
    if (!isRecord(row) || !Number.isInteger(row.firstPage) || row.firstPage < 1) continue
    if (!(row.pages >= 1)) continue
    bookmarks.push({ title: bookmarkTitle(row), page: row.firstPage })
  }
  return bookmarks
}
