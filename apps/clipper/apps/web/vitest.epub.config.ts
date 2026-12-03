import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
	root: fileURLToPath(new URL('.', import.meta.url)),
	test: {
		include: ['tests/epub-convergence/native.test.ts'],
		testTimeout: 45000,
		hookTimeout: 15000,
		fileParallelism: false,
		allowOnly: false
	}
})
