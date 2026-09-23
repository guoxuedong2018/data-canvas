import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

// Unit and component tests (DC_P2_01_QUALITY_GATES, T7; verification id unit-tests).
// End-to-end, visual and performance runs live in Playwright, not here.
export default defineConfig({
  resolve: {
    alias: { '@': resolve(import.meta.dirname, 'src') },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['tests/setup/vitest.setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/unit/**/*.test.{ts,tsx}'],
    exclude: ['node_modules/**', '.next/**', 'tests/e2e/**', 'tests/visual/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      reportsDirectory: 'coverage',
      include: ['src/**/*.{ts,tsx}'],
      // Reported, not enforced: the first tests are characterization tests, and a
      // threshold at this stage only invites tests written to move the number.
      thresholds: undefined,
    },
  },
});
