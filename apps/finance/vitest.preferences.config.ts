import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'

// Storage qualification needs neither an app server nor generated catalogs.
export default defineConfig({
	tsconfig: resolve('tests/preferences/tsconfig.json'),
	test: {
		include: [
			'src/lib/contracts/preferences.test.ts',
			'src/lib/machines/accounts/account-order.test.ts',
			'src/lib/machines/accounts/account-order-persistence.test.ts',
			'tests/preferences/native.test.ts'
		],
		expect: { requireAssertions: true },
		testTimeout: 30_000,
		hookTimeout: 30_000,
		fileParallelism: false
	}
})
