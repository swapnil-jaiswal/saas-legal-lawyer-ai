// Every shipped document type definition, in picker order. Planner-owned: pieces add definitions in their own files.
import type { DocTypeDefinition } from '../doctype'
import { V1_DEFINITIONS } from './v1'
import { APPLICATION_DEFINITIONS } from './applications'
import { NOTICE_DEFINITIONS } from './notices'
import { PLEADING_DEFINITIONS } from './pleadings'
import { APPEAL_DEFINITIONS } from './appeals'
import { CASE_APPLICATION_DEFINITIONS } from './caseApplications'
import { BAIL_APPLICATION_DEFINITIONS } from './bailApplication'
import { WRIT_REJOINDER_DEFINITIONS } from './writRejoinder'
import { COUNTER_AFFIDAVIT_DEFINITIONS } from './counterAffidavit'

// The kind of every required date field: a 'fact' date is part of what the paper states and stops the download
// when it is empty; a 'paper' date is the date the paper itself is made, which only warns and leaves a line to fill
// in by hand. One table for every reader (the gate and the builder), beside the definitions it describes.
export type RequiredDateKind = 'fact' | 'paper'

export const REQUIRED_DATE_KINDS: Readonly<Record<string, Readonly<Record<string, RequiredDateKind>>>> = {
  notice_tpa_106: { notice_date: 'paper' },
  notice_ni_138: { cheque_date: 'fact', return_memo_date: 'fact', notice_date: 'paper' },
  replication: { reply_served_date: 'fact' },
  rejoinder: { reply_served_date: 'fact' },
  counter_affidavit: { filing_date: 'fact' },
  writ_rejoinder_affidavit: { filing_date: 'fact' },
  interim_order_application: { interim_order_date: 'fact' },
  condonation_application: { order_date: 'fact' },
  substitution_application: { death_date: 'fact' },
  first_appeal: { decree_date: 'fact' },
  second_appeal: { decree_date: 'fact' },
  fafo: { order_date: 'fact' },
  special_appeal: { order_date: 'fact' },
}

/** The kind of one required date field; a field the table does not name is a fact date and blocks. */
export const requiredDateKind = (definitionId: string, fieldKey: string): RequiredDateKind =>
  REQUIRED_DATE_KINDS[definitionId]?.[fieldKey] ?? 'fact'

export const ALL_DEFINITIONS: readonly DocTypeDefinition[] = [
  ...V1_DEFINITIONS, ...APPLICATION_DEFINITIONS, ...NOTICE_DEFINITIONS, ...PLEADING_DEFINITIONS, ...APPEAL_DEFINITIONS,
  ...COUNTER_AFFIDAVIT_DEFINITIONS, ...CASE_APPLICATION_DEFINITIONS, ...BAIL_APPLICATION_DEFINITIONS,
  ...WRIT_REJOINDER_DEFINITIONS,
]
