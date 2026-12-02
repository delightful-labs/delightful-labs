import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
	root: fileURLToPath(new URL('.', import.meta.url)),
	test: {
		include: ['tests/epub-storage/native.test.ts'],
		testTimeout: 90000,
		hookTimeout: 15000,
		fileParallelism: false,
		allowOnly: false
	}
})
