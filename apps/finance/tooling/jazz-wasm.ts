import type { UserConfig } from 'vite'
import {
	jazzWorkerOptions,
	jazzWorkerAliases
} from 'delightful-local-first/backend/jazz/worker-build'

/** Shared by the application and its isolated worker bundle proof. */
export function workerRuntimeBuildConfig() {
	return {
		envPrefix: ['VITE_', 'PUBLIC_'],
		resolve: { alias: jazzWorkerAliases(import.meta.url) },
		worker: jazzWorkerOptions('_app/immutable/assets/[name].[hash][extname]')
	} satisfies Pick<UserConfig, 'resolve' | 'worker' | 'envPrefix'>
}
