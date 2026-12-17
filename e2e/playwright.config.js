// E2E для Useaway. Запуск: BASE_URL=https://deploy-preview-NNN--useaway-team.netlify.app npx playwright test
// Пишет в рабочую базу: только поездки с «TEST» в названии, каждая удаляется в конце теста.
const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 2,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.BASE_URL || 'https://deploy-preview-128--useaway-team.netlify.app',
    ...devices['Pixel 7'],
    locale: 'ru-RU',
    serviceWorkers: 'block', // без service worker: каждый запуск получает свежие файлы
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
