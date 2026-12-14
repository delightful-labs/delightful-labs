import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

// Local CLI host only. Vite resolves Finance's TS aliases without a server/listener.
const server = await createServer({
	logLevel: 'silent',
	configFile: false,
	root: fileURLToPath(new URL('..', import.meta.url)),
	server: { middlewareMode: true, watch: null, hmr: false, ws: false },
	resolve: { alias: { '#lib': fileURLToPath(new URL('../src/lib', import.meta.url)) } },
	ssr: { noExternal: ['delightful-local-first'] }
})
try {
	const module = await server.ssrLoadModule('/src/lib/migration/cli.ts')
	process.exitCode = await module.main(process.argv.slice(2))
} catch {
	process.stdout.write(JSON.stringify({ outcome: 'failed', code: 'migrationFailed' }) + '\n')
	process.exitCode = 1
} finally {
	await server.close()
}
