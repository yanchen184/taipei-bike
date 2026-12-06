import { defineConfig, devices } from '@playwright/test'

const PORT = 5186
const LOBBY_ORIGIN = process.env.LOBBY_ORIGIN ?? 'http://localhost:8797'

/** 大廳帳號實測：需要本機大廳（wrangler dev）與 auth、database、functions emulator 都已啟動 */
export default defineConfig({
  testDir: 'tests/lobby',
  fullyParallel: false,
  workers: 1,
  timeout: 240_000,
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}/`,
    locale: 'zh-TW',
    viewport: { width: 1280, height: 860 },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } } }],
  webServer: {
    command: `npx vite --host localhost --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    env: { VITE_USE_EMULATOR: 'true', VITE_LOBBY_ORIGIN: LOBBY_ORIGIN },
    reuseExistingServer: false,
    timeout: 60_000,
  },
})
