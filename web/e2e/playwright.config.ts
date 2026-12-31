import { defineConfig } from '@playwright/test';

// Testa o build estático publicado (dist-web) sob /demos/company-chatbot/, com o mock.
// PW_CHROME aponta para um Chromium já instalado, se o do Playwright não estiver disponível.
export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.ts/,
  fullyParallel: true,
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:4751',
    launchOptions: process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {},
  },
  webServer: {
    command: 'node web/e2e/serve-dist.mjs',
    cwd: '../../',
    url: 'http://127.0.0.1:4751/demos/company-chatbot/',
    reuseExistingServer: true,
    env: { PORT: '4751' },
  },
});
