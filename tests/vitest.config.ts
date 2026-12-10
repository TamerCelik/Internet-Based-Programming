import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@prisma/client': path.resolve(__dirname, '../backend/node_modules/@prisma/client'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: [
      'backend/**/*.test.ts',
      'security/**/*.test.ts',
      'performance/**/*.test.ts',
    ],
    exclude: ['e2e/**', 'node_modules/**'],
    fileParallelism: false,
    testTimeout: 20000,
  },
});
