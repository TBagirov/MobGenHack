import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'
const baseURL = 'http://127.0.0.1:4297'
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 45000,
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: {
    command: 'npm start',
    url: baseURL + '/api/v1/catalog',
    env: {
      GEN_PROVIDER:'rules',
      STT_URL: process.env.ISKRA_TEST_WAV ? 'http://127.0.0.1:8100' : '',
      PORT: '4297',
      APP_ORIGIN: baseURL,
      DB_PATH: 'data/e2e-' + randomUUID() + '.sqlite',
      LIMIT_SCALE: '20',
    },
    reuseExistingServer: false,
  },
})
