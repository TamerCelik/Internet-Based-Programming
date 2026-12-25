import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const backendDir = path.resolve(__dirname, '../backend');
const frontendDir = path.resolve(__dirname, '../frontend');

export default defineConfig({
  testDir: './e2e',
  reporter: 'list',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'node dist/server.js',
      cwd: backendDir,
      url: 'http://127.0.0.1:4000/api/health',
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        NODE_ENV: 'test',
        PORT: '4000',
        USE_IN_MEMORY_DB: 'true',
        CORS_ORIGIN: 'http://127.0.0.1:4173',
        JWT_SECRET: 'e2e-parent-jwt-secret-minimum-32-characters',
        DEVICE_JWT_SECRET: 'e2e-device-jwt-secret-minimum-32-characters',
        API_RATE_LIMIT_MAX: '2000',
        SENSITIVE_RATE_LIMIT_MAX: '500',
      },
    },
    {
      command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4173',
      cwd: frontendDir,
      url: 'http://127.0.0.1:4173',
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        VITE_API_URL: 'http://127.0.0.1:4000',
      },
    },
  ],
});
