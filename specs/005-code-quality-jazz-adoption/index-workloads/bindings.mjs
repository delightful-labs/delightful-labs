// Research-only schema variants. Production sources/generated files are read, never edited.
import { readFile, writeFile, mkdtemp, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
export const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
export const projects = {
	finance: {
		directory: join(root, 'apps/finance'),
		schema: 'src/lib',
		definition: 'restoreDefinition',
		candidates: {
			transactions: [['organizationId', 'accountId', 'source', 'bookedOn']],
			simplefinSyncAttempts: [
				['organizationId', 'connectionId', 'startedAt'],
				['organizationId', 'connectionId', 'finishedAt']
			]
		}
	},
	clipper: {
		directory: join(root, 'apps/clipper/apps/web'),
		schema: 'src/lib/backend/jazz',
		definition: 'definition',
		candidates: {
			notes: [['libraryId', 'documentId', 'highlightId']],
			highlights: [['libraryId', 'documentId']],
			tags: [['libraryId', 'key']]
		}
	}
}
const cliRequire = createRequire(join(projects.clipper.directory, 'package.json'))
const esbuild = cliRequire.resolve('esbuild/bin/esbuild')
function run(command, args, cwd) {
	const result = spawnSync(command, args, { cwd, encoding: 'utf8' })
	if (result.status !== 0)
		throw new Error(result.stderr || result.stdout || 'Fixture generation failed')
}
export async function bindings(project, variant) {
	const config = projects[project],
		sourceDir = join(config.directory, config.schema)
	const require = createRequire(join(config.directory, 'package.json'))
	const manifest = require.resolve('jazz-tools/package.json')
	const sdk = JSON.parse(await readFile(manifest, 'utf8'))
	assert.equal(sdk.version, '2.0.0-beta.1')
	const entry = require.resolve('jazz-tools'),
		backend = require.resolve('jazz-tools/backend')
	const scratch = await mkdtemp(join(tmpdir(), `delightful-${project}-${variant}-`))
	const schemaPath = join(scratch, 'schema.ts')
	function imports(source) {
		return source.replace(/from (['"])([^'"]+)\1/g, (match, _quote, specifier) => {
			const target =
				specifier === './schema.js'
					? schemaPath
					: specifier.startsWith('.')
						? resolve(sourceDir, specifier.replace(/\.js$/, '.ts'))
						: require.resolve(specifier)
			return 'from ' + JSON.stringify(pathToFileURL(target).href)
		})
	}
	let source = await readFile(join(sourceDir, 'schema.ts'), 'utf8')
	const baseline = JSON.parse(await readFile(join(sourceDir, 'jazz.app.json'), 'utf8'))
	if (project === 'clipper') {
		assert.ok(source.includes('export const schema = s.defineSchema({'))
		assert.ok(source.trimEnd().endsWith('})'))
		source =
			source
				.replace('export const schema = s.defineSchema({', 'const definition = {')
				.trimEnd()
				.slice(0, -2) + '}\n'
	} else {
		assert.ok(source.includes('export const schema = s.defineSchema(restoreDefinition)'))
		source = source.replace('export const schema = s.defineSchema(restoreDefinition)', '')
	}
	const replacements =
		variant === 'composite'
			? Object.entries(config.candidates)
					.map(([table, indexes]) => {
						const columns = Object.keys(baseline.tables[table].columns)
						assert.equal(
							baseline.tables[table].indexes,
							undefined,
							'Reassess preservation if production indexes change'
						)
						return `${table}: ${config.definition}.${table}.indexOnly(${JSON.stringify(columns)})${indexes.map((columns) => `.compositeIndex(${JSON.stringify(columns)})`).join('')}`
					})
					.join(',\n')
			: ''
	source += `export const schema=s.defineSchema({...${config.definition},${replacements}})\n`
	await writeFile(schemaPath, imports(source))
	await writeFile(
		join(scratch, 'permissions.ts'),
		imports(await readFile(join(sourceDir, 'permissions.ts'), 'utf8'))
	)
	run(
		process.execPath,
		[resolve(dirname(manifest), sdk.bin['jazz-tools']), 'generate', '--schema-dir', scratch],
		scratch
	)
	const generatedApp = JSON.parse(await readFile(join(scratch, 'jazz.app.json'), 'utf8'))
	for (const [table, definition] of Object.entries(baseline.tables)) {
		const actual = { ...generatedApp.tables[table] }
		delete actual.indexes
		const original = { ...definition }
		delete original.indexes
		assert.deepEqual(actual, original, `${table} schema drift`)
		if (variant === 'composite' && config.candidates[table])
			assert.deepEqual(generatedApp.tables[table].indexes, [
				...Object.keys(definition.columns),
				...config.candidates[table]
			])
	}
	const permissions = JSON.parse(await readFile(join(scratch, 'jazz.permissions.json'), 'utf8'))
	const originalPermissions = JSON.parse(
		await readFile(join(sourceDir, 'jazz.permissions.json'), 'utf8')
	)
	delete permissions.$generated
	delete originalPermissions.$generated
	assert.deepEqual(permissions, originalPermissions, 'Permission drift in benchmark')
	let generated = await readFile(join(scratch, 'jazz.generated.ts'), 'utf8')
	generated = generated.replace(
		'"./jazz.computed.js"',
		JSON.stringify(join(sourceDir, 'jazz.computed.ts'))
	)
	generated = generated.replace('from "jazz-tools"', 'from ' + JSON.stringify(entry))
	await writeFile(join(scratch, 'bindings.ts'), generated)
	const cache = join(config.directory, 'node_modules/.cache/delightful-index-workloads')
	await mkdir(cache, { recursive: true })
	const output = join(
		cache,
		`${project}-${variant}-${createHash('sha256').update(scratch).digest('hex').slice(0, 10)}.mjs`
	)
	run(
		esbuild,
		[
			join(scratch, 'bindings.ts'),
			'--bundle',
			'--platform=node',
			'--format=esm',
			'--target=node24',
			`--external:${entry}`,
			`--outfile=${output}`
		],
		config.directory
	)
	const { app } = await import(pathToFileURL(output).href)
	const { createJazz, sqlite } = await import(pathToFileURL(backend).href)
	return {
		app,
		permissions,
		createJazz,
		sqlite,
		scratch,
		output,
		sourceHash: createHash('sha256')
			.update(JSON.stringify(baseline))
			.update(JSON.stringify(originalPermissions))
			.digest('hex'),
		indexes: config.candidates
	}
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const fixture = await bindings(process.argv[2] ?? 'clipper', process.argv[3] ?? 'composite')
	console.log(
		JSON.stringify({
			scratch: fixture.scratch,
			tables: Object.keys(fixture.app).length,
			sourceHash: fixture.sourceHash
		})
	)
}
