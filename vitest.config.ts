import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    passWithNoTests: true,
    projects: [
      {
        test: {
          name: 'core',
          environment: 'node',
          include: ['packages/core/src/**/*.test.ts'],
          passWithNoTests: true,
        },
      },
      {
        test: {
          name: 'relay',
          environment: 'node',
          include: ['apps/relay/src/**/*.test.ts'],
          passWithNoTests: true,
        },
      },
      {
        test: {
          name: 'scripts',
          environment: 'node',
          include: ['scripts/**/*.test.ts'],
          passWithNoTests: true,
        },
      },
      {
        test: {
          name: 'web',
          environment: 'jsdom',
          include: ['apps/web/src/**/*.test.{ts,tsx}'],
          setupFiles: ['apps/web/src/test-setup.ts'],
          globals: true,
          passWithNoTests: true,
        },
      },
    ],
  },
})
