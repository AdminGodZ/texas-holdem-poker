import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 3100);

const scratch = join(import.meta.dirname, '.e2e');

// Every run starts with an empty database. Playwright reads this file again in every worker, which
// must not empty it a second time.
const dataDir = join(scratch, `postgres-${port}`);
if (!process.env.POKER_E2E_READY) rmSync(dataDir, { recursive: true, force: true });
process.env.POKER_E2E_READY = '1';

/** Firefox on a Mac insists on a profile folder in the home directory. This one keeps it out of yours. */
const firefoxHome = join(scratch, 'home');
mkdirSync(join(firefoxHome, 'Library', 'Application Support'), { recursive: true });

/** Runs the built site on its own port with an empty database. Build first: `npm run test:e2e` does both. */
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
  ],
  webServer: {
    command: 'node apps/server/src/index.ts',
    url: `http://localhost:${port}/api/health`,
    reuseExistingServer: false,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 3000 },
    env: { PORT: String(port), DATA_DIR: dataDir, GAME_PACE: '0.1', AUTH_LIMIT: '1000' },
  },
});
