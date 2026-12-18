import { fileURLToPath } from 'node:url'
import type { Plugin, UserConfig } from 'vite'
const path = (name: string) => fileURLToPath(new URL(name, import.meta.url))
function fixturePlugin(): Plugin {
	return {
		name: 'finance-native-worker-fixtures',
		enforce: 'pre',
		transform(code, id) {
			const file = id.split('?')[0]
			if (this.environment.name === 'ssr') {
				if (file?.endsWith('/src/lib/server/jazz.ts')) {
					const opening = 'const options = {'
					if (!code.includes(opening)) this.error('Native authority fixture boundary changed')
					return code.replace(opening, opening + '\n sessionTtlSeconds: 5,')
				}
				if (!file?.endsWith('/src/hooks.server.ts')) return
				const opening = 'export const handle: Handle = handleParaglide'
				if (!code.includes(opening)) this.error('Native server fixture boundary changed')
				return [
					'import { fixtureAuthority } from ' + JSON.stringify(path('./authority.server.ts')) + ';',
					code.replace(
						opening,
						`export const handle: Handle = (input) => input.event.url.pathname === '/__finance_fixture/authority' ? fixtureAuthority(input.event.request) : handleParaglide(input)`
					)
				].join('\n')
			}
			if (file?.endsWith('/src/lib/runtime/worker/client.ts')) {
				const opening = 'open: () => ({ worker: createWorker() })'
				if (!code.includes(opening)) this.error('Native Worker fixture capture boundary changed')
				return [
					'import {registerFixtureWorker} from ' + JSON.stringify(path('./window.ts')) + ';',
					code.replace(
						opening,
						'open: () => {const worker = createWorker();registerFixtureWorker(worker);return {worker}}'
					)
				].join('\n')
			}
			if (file && /\/backend\/jazz\/backup\.[jt]s$/.test(file)) {
				const opening = 'throw createJazzExportError(jazzExportFailure(error))'
				if (!code.includes(opening)) this.error('Native backup diagnostic boundary changed')
				return [
					'import {diagnosticError as backupDiagnosticError} from ' +
						JSON.stringify(path('../../../src/lib/diagnostics/error-details.ts')) +
						';',
					code.replace(
						opening,
						`console.error('[backup-read-diagnostic]', backupDiagnosticError(error));${opening}`
					)
				].join('\n')
			}
			if (file?.endsWith('/src/lib/runtime/worker/application.worker.ts'))
				return ['import ' + JSON.stringify(path('./registry.ts')) + ';', code].join('\n')
			if (file && /\/backend\/jazz\/session-runtime\.[jt]s$/.test(file)) {
				const opening = 'const session = await createJazzClient(captured)'
				if (code.includes('captureSession(session)')) return
				if (!code.includes(opening)) this.error('Native session fixture capture boundary changed')
				return [
					'import {captureSession} from ' + JSON.stringify(path('./session.ts')) + ';',
					code.replace(opening, opening + ';captureSession(session)')
				].join('\n')
			}
		}
	}
}
/** Fixture capture observes our one native adapter; it never aliases or replaces the SDK. */
export function workerFixtureConfig() {
	return {
		// Preserve one ESM capture slot instead of inlining it into dependency output.
		optimizeDeps: { exclude: ['delightful-local-first'] },
		plugins: [fixturePlugin()],
		worker: { plugins: () => [fixturePlugin()] }
	} satisfies UserConfig
}
