import { defineConfig, devices } from '@playwright/test'
import base from './base.js'
export default defineConfig({
	...base,
	testMatch: 'transaction-tag-input.e2e.ts',
	projects: [
		{ name: 'chromium-touch', use: { ...devices['Pixel 7'], browserName: 'chromium' } },
		{ name: 'webkit-touch', use: { ...devices['iPhone 13'] } }
	]
})
