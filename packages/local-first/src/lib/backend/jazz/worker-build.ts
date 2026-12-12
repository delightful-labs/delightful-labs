import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

/** Node/build-only: resolve assets from the consumer's SDK and its own WASM dependency. */
export function resolveJazzWorkerAssets(consumerUrl: string | URL) {
	const sdk = createRequire(consumerUrl).resolve('jazz-tools/package.json')
	const wasmEntry = createRequire(sdk).resolve('jazz-wasm')
	return {
		brokerEntry: join(dirname(sdk), 'dist/worker/jazz-broker-worker.js'),
		wasmEntry,
		wasmPlainEntry: createRequire(sdk).resolve('jazz-wasm/plain'),
		wasmBinary: join(dirname(wasmEntry), 'jazz_wasm_bg.wasm')
	}
}

/** Use the same SDK-owned asset resolution in app, worker and extension builds. */
export function jazzWorkerAliases(consumerUrl: string | URL) {
	const assets = resolveJazzWorkerAssets(consumerUrl)
	return [
		{ find: /^#jazz-broker-worker/, replacement: assets.brokerEntry },
		{ find: /^jazz-wasm$/, replacement: assets.wasmEntry },
		{ find: /^jazz-wasm\/plain$/, replacement: assets.wasmPlainEntry },
		{ find: /^#jazz-wasm-binary/, replacement: assets.wasmBinary }
	]
}

/** Keep Jazz's account registry in one module instance. Split worker chunks can
 * import their entry again, which affected WebKit builds evaluate a second time. */
export function jazzWorkerOptions(assetFileNames?: string): {
	format: 'es'
	rolldownOptions: { output: { codeSplitting: false; assetFileNames?: string } }
} {
	return {
		format: 'es',
		rolldownOptions: {
			output: {
				codeSplitting: false,
				...(assetFileNames === undefined ? {} : { assetFileNames })
			}
		}
	}
}
