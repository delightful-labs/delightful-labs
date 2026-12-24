import { defineConfig, devices } from '@playwright/test'
import base from './playwright.form-presentation.config.js'
export default defineConfig({
	...base,
	grep: /tag autocomplete/,
	use: { ...base.use, ...devices['iPhone 13'] }
})
