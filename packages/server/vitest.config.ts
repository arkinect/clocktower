import { defineConfig } from 'vitest/config';

// The floor applies when coverage is on (npm run test:coverage). It sits a little under where the package is.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    // main.ts only starts the server. test/main.test.ts runs it as a process of its own, which coverage cannot see.
    coverage: { include: ['src/**'], exclude: ['src/main.ts'], thresholds: { lines: 99.9, branches: 98 } },
  },
});
