import { defineConfig } from '@playwright/test'
import base from './base.js'

const port = process.env.FINANCE_E2E_PORT ?? '5190'
const baseURL = `http://127.0.0.1:${port}`
export default defineConfig({
	...base,
	testMatch: '**/sharing.e2e.ts',
	testIgnore: [],
	workers: 1,
	use: {
		...base.use,
		baseURL,
		actionTimeout: 15_000,
		navigationTimeout: 15_000,
		trace: 'off',
		screenshot: 'off',
		video: 'off'
	},
	webServer: {
		command: `FINANCE_PREVIEW=true pnpm exec vite build --config vite.sharing-e2e.config.ts && mkdir -p test-results && FINANCE_PREVIEW=true pnpm exec vite preview --config vite.sharing-e2e.config.ts --host 0.0.0.0 --port ${port} --strictPort 2>test-results/sharing-server.log`,
		url: baseURL,
		timeout: 180_000,
		reuseExistingServer: false,
		env: { PUBLIC_DEBUG: 'false' }
	}
})
