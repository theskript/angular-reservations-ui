import { defineConfig, devices } from '@playwright/test';

const ci = Boolean(process.env['CI']);
const port = 4300;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chrome',
      use: { ...devices['Desktop Chrome'], ...(ci ? {} : { channel: 'chrome' }) },
    },
  ],
  webServer: {
    command: `npx ng serve --configuration production --host 127.0.0.1 --port ${port} --live-reload=false`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !ci,
    timeout: 180_000,
    env: { NG_CLI_ANALYTICS: 'false' },
  },
});
