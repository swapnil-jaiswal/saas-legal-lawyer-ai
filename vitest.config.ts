import { defineConfig } from 'vitest/config'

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
