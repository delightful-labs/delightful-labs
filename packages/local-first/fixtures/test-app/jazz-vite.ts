import { jazzWorkerAliases } from 'delightful-local-first/backend/jazz/worker-build'
import type { InlineConfig } from 'vite'

/** Resolve the binary beside the SDK's own WASM package, preserving its version. */
export function jazzFixtureAssets(): Pick<InlineConfig, 'resolve' | 'optimizeDeps'> {
	return {
		optimizeDeps: {
			exclude: ['jazz-tools', 'jazz-wasm'],
			include: ['xstate', 'zod']
		},
		resolve: { alias: jazzWorkerAliases(import.meta.url) }
	}
}
