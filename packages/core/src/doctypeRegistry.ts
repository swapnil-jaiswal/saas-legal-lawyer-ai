// Validation and lookup of document type definitions (piece N-1-doctype-registry). Pure: no I/O, no clock.
import type {
  BuildRegistryFn, CatalogueOfFn, DefinitionByIdFn, RequiredSectionsOfFn, ResolveSlotsFn, StandardPartsOfFn,
  SwornSectionsOfFn, ValidateDefinitionFn,
} from './doctype'

export const validateDefinition: ValidateDefinitionFn = () => { throw new Error('not built yet') }
export const buildRegistry: BuildRegistryFn = () => { throw new Error('not built yet') }
export const definitionById: DefinitionByIdFn = () => { throw new Error('not built yet') }
export const catalogueOf: CatalogueOfFn = () => { throw new Error('not built yet') }
export const resolveSlots: ResolveSlotsFn = () => { throw new Error('not built yet') }
export const requiredSectionsOf: RequiredSectionsOfFn = () => { throw new Error('not built yet') }
export const swornSectionsOf: SwornSectionsOfFn = () => { throw new Error('not built yet') }
export const standardPartsOf: StandardPartsOfFn = () => { throw new Error('not built yet') }
