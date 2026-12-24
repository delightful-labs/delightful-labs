import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { svelte } from '@sveltejs/vite-plugin-svelte'
import svg from '@poppanator/sveltekit-svg'

export default defineConfig({
	root: fileURLToPath(new URL('../../../../apps/finance/', import.meta.url)),
	plugins: [svelte({ configFile: false }), svg()],
	resolve: {
		dedupe: ['delightful-local-first', 'delightful-ui', 'svelte', 'xstate', 'jazz-tools']
	},
	ssr: { noExternal: ['delightful-local-first', 'delightful-ui', 'tdesign-icons-svg'] },
	test: {
		environment: 'node',
		include: [fileURLToPath(new URL('./adapters.test.ts', import.meta.url))],
		fileParallelism: false
	}
})
