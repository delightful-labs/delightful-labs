import { defineConfig } from 'vitest/config'
export default defineConfig({
	test: {
		include: ['apps/web/tests/benchmarks/library-projection.bench.ts'],
		testTimeout: 60000,
		hookTimeout: 60000,
		fileParallelism: false
	}
})
