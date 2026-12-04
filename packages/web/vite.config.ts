import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The release version, shown in the Storyteller's Log tab. A release build passes the tag it was built from
// (APP_VERSION), so the number follows the tag. Anything else falls back to the root package's version.
const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version: string };
const version = process.env['APP_VERSION'] || pkg.version;

const server = process.env['VITE_SERVER'] ?? 'http://localhost:8080';

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  server: { proxy: { '/api': server, '/healthz': server, '/ws': { target: server, ws: true } } },
  // The floor applies when coverage is on (npm run test:coverage). The store, the router and most whole screens have
  // no unit tests yet, which is why it is this low.
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    // main.tsx only starts the app: the browser tests run it.
    coverage: { include: ['src/**'], exclude: ['src/main.tsx'], thresholds: { lines: 99.9, branches: 92 } },
  },
});
