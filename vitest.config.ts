import { defineConfig } from 'vitest/config';

// CI sets VITEST_JSON_REPORT to a file path to get exact test counts, e.g. to fail when a test was skipped.
const jsonReport = process.env.VITEST_JSON_REPORT;

export default defineConfig({
  test: {
    include: ['{apps,packages}/*/src/**/*.test.{ts,tsx}', '.claude/hooks/*.test.mjs'],
    ...(jsonReport ? { reporters: ['default', 'json'], outputFile: { json: jsonReport } } : {}),
  },
});
