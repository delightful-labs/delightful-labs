import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		include: ['tests/epub-convergence/native.test.ts'],
		testTimeout: 45000,
		hookTimeout: 15000,
		fileParallelism: false,
		allowOnly: false
	}
})
