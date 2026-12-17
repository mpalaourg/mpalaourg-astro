import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  outputDir: '.cache/browser-results',
  use: {
    baseURL: 'https://portfolio.test',
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    reducedMotion: 'reduce',
  },
  workers: 3,
  timeout: 15000,
});
