import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 3100);

/** Firefox on a Mac insists on a profile folder in the home directory. This one keeps it out of yours. */
const firefoxHome = join(import.meta.dirname, '.e2e', 'home');
mkdirSync(join(firefoxHome, 'Library', 'Application Support'), { recursive: true });

/** Runs the built site on its own port with an empty database in memory. Build first: `npm run test:e2e` does both. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 45_000,
  expect: { timeout: 8000 },
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'firefox',
      use: {
        ...devices['Desktop Firefox'],
        launchOptions: process.platform === 'darwin' ? { env: { ...process.env, HOME: firefoxHome, CFFIXED_USER_HOME: firefoxHome } } : {},
      },
    },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'node e2e/server.ts',
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 },
    env: { PORT: String(port) },
  },
});
