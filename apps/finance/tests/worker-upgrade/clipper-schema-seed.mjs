import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createJazz, files, sqlite } from 'jazz-tools/backend'

// The approved Clipper schema reset retired alpha observation sets. Seed the
// current scalar/JSON schema with the previous beta, then open it with the candidate.
const require = createRequire(import.meta.url)
const sdk = createRequire(require.resolve('jazz-tools/package.json'))
const { build } = sdk('esbuild')
const schemaDir = join(process.cwd(), 'src/lib/backend/jazz')
await build({
	entryPoints: [join(schemaDir, 'jazz.generated.ts')],
	outfile: 'retained-schema.mjs',
	bundle: true,
	packages: 'external',
	platform: 'node',
	format: 'esm'
})
const { app } = await import('./retained-schema.mjs')
const permissions = JSON.parse(await readFile(join(schemaDir, 'jazz.permissions.json'), 'utf8'))
const compiled = JSON.parse(
	execFileSync('pnpm', ['exec', 'jazz-tools', 'schema', 'compile', '--schema-dir', schemaDir], {
		encoding: 'utf8'
	})
)
const schemaHash = compiled.schema.schemas.at(-1)?.hash
if (!schemaHash) throw new Error('Missing compiled schema hash')
const target = process.argv[2]
if (!target) throw new Error('Retained fixture output directory required')
const directory = await mkdtemp(join(target, 'retained-clipper-beta7-'))
const jazz = createJazz({
	app,
	permissions,
	store: sqlite({ path: directory, blobs: files() })
})
const libraryId = crypto.randomUUID(),
	documentId = crypto.randomUUID()
const earlier = {
	version: 1,
	offset: 80,
	quote: 'Reading',
	prefix: '',
	suffix: '',
	interactedAt: '2026-11-30T12:00:00Z'
}
const later = { ...earlier, offset: 20, interactedAt: '2026-11-30T12:01:00Z' }
try {
	await jazz.ready()
	await jazz.db
		.insert(app.libraries, { ownerId: libraryId, bootstrapVersion: '1' }, { id: libraryId })
		.wait({ tier: 'global' })
	await jazz.db
		.insert(
			app.libraryDocuments,
			{
				libraryId,
				sourceUrl: 'https://example.com/retained-reading',
				readingProgress: 0.8,
				resumePosition: earlier
			},
			{ id: documentId }
		)
		.wait({ tier: 'global' })
	await jazz.db
		.update(app.libraryDocuments, documentId, { readingProgress: 0.2, resumePosition: later })
		.wait({ tier: 'global' })
	await writeFile(
		join(target, 'retained-baseline.json'),
		JSON.stringify(
			{
				sdk: '2.0.0-beta.7',
				schemaHash,
				appId: jazz.appId,
				directory,
				libraryId,
				documentId,
				earlier,
				later
			},
			null,
			2
		)
	)
} finally {
	await jazz.close()
}
