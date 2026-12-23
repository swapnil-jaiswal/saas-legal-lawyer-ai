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

export const ALL_DEFINITIONS: readonly DocTypeDefinition[] = [
  ...V1_DEFINITIONS, ...APPLICATION_DEFINITIONS, ...NOTICE_DEFINITIONS, ...PLEADING_DEFINITIONS, ...APPEAL_DEFINITIONS,
  ...COUNTER_AFFIDAVIT_DEFINITIONS, ...CASE_APPLICATION_DEFINITIONS, ...BAIL_APPLICATION_DEFINITIONS,
  ...WRIT_REJOINDER_DEFINITIONS,
]
