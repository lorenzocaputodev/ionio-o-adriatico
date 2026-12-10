import { defineConfig, devices } from '@playwright/test';

// --- Prove nel browser: pagina vera, previsioni finte, orologio fermo ---

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:5180' },
  projects: [{ name: 'telefono', use: { ...devices['Pixel 7'], locale: 'it-IT' } }],
  webServer: {
    command: 'npx vite --port 5180 --strictPort --bypass-lock',
    url: 'http://localhost:5180',
    reuseExistingServer: !process.env.CI,
  },
});
