import { jazzRuntimeBuildConfig } from 'delightful-local-first/backend/jazz/worker-build'

/** The app and isolated worker proof use the same native module/build contract. */
export function workerRuntimeBuildConfig() {
	return jazzRuntimeBuildConfig(import.meta.url, '_app/immutable/assets/[name].[hash][extname]')
}
