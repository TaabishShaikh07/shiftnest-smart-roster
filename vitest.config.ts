import { defineConfig } from 'vitest/config';

// Unit tests run in Node with no browser or network. The optional
// integration test (src/api/integration.test.ts) talks to a running backend
// only when API_INTEGRATION_URL is set.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
    // Live-backend tests share one database: run files one at a time then.
    fileParallelism: !process.env.API_INTEGRATION_URL,
  },
});
