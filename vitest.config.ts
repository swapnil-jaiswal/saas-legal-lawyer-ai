import { configDefaults, defineConfig } from 'vitest/config'

// The timed speed tests measure one keystroke of work on a large draft, so they run one file at a time in their own
// project: a second file running beside them would take the time another worker is using and fail a tight limit.
const speedTests = [
  'packages/core/src/annexures.speed.test.ts',
  'packages/core/src/caseLookAlike.speed.test.ts',
  'packages/core/src/caseNameDecisions.speed.test.ts',
  'packages/core/src/caseNameForms.speed.test.ts',
  'packages/core/src/caseNameForms.spellings.speed.test.ts',
  'packages/core/src/checks.quotes.repair5.speed.test.ts',
  'packages/core/src/checks.speed.test.ts',
  'packages/core/src/draftSearch.speed.test.ts',
  'packages/core/src/finalWord.speed.test.ts',
  'packages/core/src/importText.numbering.speed.test.ts',
  'packages/core/src/noticeDemand.speed.test.ts',
  'packages/core/src/noticePartyNames.speed.test.ts',
  'packages/core/src/pageLines.speed.test.ts',
  'packages/core/src/sentences.speed.test.ts',
]

export default defineConfig({
  test: {
    // Global only: vitest rejects passWithNoTests inside a project entry. A run that finds no test file fails, so a
    // CI shard (or a path filter) that ends up with nothing to run is a red check, never a silent green one.
    passWithNoTests: false,
    projects: [
      {
        test: {
          name: 'core',
          environment: 'node',
          include: ['packages/core/src/**/*.test.ts'],
          exclude: [...configDefaults.exclude, ...speedTests],
        },
      },
      {
        test: {
          name: 'core-speed',
          environment: 'node',
          include: speedTests,
          fileParallelism: false,
        },
      },
      {
        test: {
          name: 'relay',
          environment: 'node',
          include: ['apps/relay/src/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'scripts',
          environment: 'node',
          include: ['scripts/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'guide',
          environment: 'node',
          include: ['docs/guide/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'web',
          environment: 'jsdom',
          include: ['apps/web/src/**/*.test.{ts,tsx}'],
          setupFiles: ['apps/web/src/test-setup.ts'],
          globals: true,
        },
      },
    ],
  },
})
