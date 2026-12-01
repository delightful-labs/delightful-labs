import assert from 'node:assert/strict'
import { execFile as execute } from 'node:child_process'
import {
	glob,
	mkdir,
	mkdtemp,
	readFile,
	readdir,
	realpath,
	rm,
	symlink,
	writeFile
} from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build, type Plugin } from 'vite'
import { z } from 'zod'

const execFile = promisify(execute)
const web = resolve(dirname(fileURLToPath(import.meta.url)), '..'),
	coordinator = resolve(web, '../..')
const manifest = z
	.object({
		name: z.literal('@delightful-clipper/web'),
		exports: z.record(
			z.string(),
			z.union([z.string(), z.object({ svelte: z.string(), default: z.string() })])
		)
	})
	.parse(JSON.parse(await readFile(join(web, 'package.json'), 'utf8')))
for await (const file of glob('apps/extension/src/**/*.{ts,svelte}', {
	cwd: coordinator,
	exclude: ['**/*.test.ts', '**/*.spec.ts']
}))
	assert.doesNotMatch(
		await readFile(join(coordinator, file), 'utf8'),
		/\.\.\/[^'"\n]*web\/src\//,
		file
	)

const temporary = await mkdtemp(join(tmpdir(), 'clipper-shared-exports-'))
try {
	await execFile(
		'pnpm',
		['--config.ignore-scripts=true', 'pack', '--pack-destination', temporary],
		{ cwd: web }
	)
	const archive = (await readdir(temporary)).find((name) => name.endsWith('.tgz'))
	if (!archive) throw new Error('Missing packed Clipper package')
	const tarball = join(temporary, archive)
	const inventory = (await execFile('tar', ['-tzf', tarball])).stdout
	assert.doesNotMatch(
		inventory,
		/(?:^package\/(?:\.env|\.netlify|\.svelte-kit|src\/routes))|\.(?:test|spec)\.|test-support\.|\/fixtures\/|src\/lib\/server\//m
	)
	const consumer = join(temporary, 'consumer'),
		packed = join(consumer, 'node_modules/@delightful-clipper/web')
	await mkdir(packed, { recursive: true })
	await execFile('tar', ['-xzf', tarball, '--strip-components=1', '-C', packed])
	await symlink(join(web, 'node_modules'), join(packed, 'node_modules'), 'dir')
	await writeFile(join(consumer, 'package.json'), JSON.stringify({ type: 'module' }))
	const resolver = createRequire(join(consumer, 'consumer.cjs'))
	for (const [subpath, entry] of Object.entries(manifest.exports)) {
		assert(!subpath.includes('*'), 'Shared exports must be explicit')
		assert.equal(
			await realpath(resolver.resolve(manifest.name + subpath.slice(1))),
			await realpath(join(packed, typeof entry === 'string' ? entry : entry.default))
		)
	}
	assert.throws(() => resolver.resolve('@delightful-clipper/web/src/lib/backend/jazz/account.ts'), {
		code: 'ERR_PACKAGE_PATH_NOT_EXPORTED'
	})
	const entry = join(consumer, 'index.ts')
	await writeFile(
		entry,
		Object.keys(manifest.exports)
			.map(
				(subpath, index) => `export * as entry${index} from '${manifest.name}${subpath.slice(1)}'`
			)
			.join('\n')
	)
	const guard: Plugin = {
		name: 'packed-clipper-boundary',
		generateBundle(_options, bundle) {
			for (const output of Object.values(bundle)) {
				if (output.type !== 'chunk') continue
				for (const module of Object.keys(output.modules)) {
					assert(!module.startsWith(join(web, 'src')), 'Packed consumer loaded original web source')
					assert(
						!module.startsWith(join(packed, 'src/lib/server')),
						'Server module in shared browser API'
					)
				}
			}
		}
	}
	await build({
		root: consumer,
		configFile: join(coordinator, 'apps/extension/vite.config.ts'),
		logLevel: 'warn',
		plugins: [guard],
		build: {
			outDir: join(temporary, 'browser'),
			emptyOutDir: true,
			lib: { entry, formats: ['es'], fileName: 'consumer' },
			rollupOptions: { input: entry, preserveEntrySignatures: 'strict' }
		}
	})
	const contracts = join(consumer, 'contracts.ts')
	await writeFile(
		contracts,
		`
import { normalizedSource } from '@delightful-clipper/web/capture/source'
import { saveArticleRequestSchema } from '@delightful-clipper/web/contracts/articles'
import { webUrlSchema } from '@delightful-clipper/web/contracts/values'
import { action } from '@delightful-clipper/web/localization'
if (normalizedSource('https://example.com/article#section') !== 'https://example.com/article') throw new Error('URL identity changed')
if (!saveArticleRequestSchema.safeParse({ url: 'https://example.com/article' }).success) throw new Error('Capture contract rejected')
if (webUrlSchema.safeParse('javascript:alert(1)').success) throw new Error('Unsafe URL accepted')
if (!action('restore', 'account')) throw new Error('Localization unavailable')
`
	)
	const outDir = join(temporary, 'contracts')
	await build({
		root: consumer,
		configFile: false,
		logLevel: 'warn',
		build: {
			outDir,
			emptyOutDir: true,
			lib: { entry: contracts, formats: ['es'], fileName: () => 'contracts.mjs' }
		}
	})
	await execFile(process.execPath, [join(outDir, 'contracts.mjs')])
	console.log(
		`Qualified ${Object.keys(manifest.exports).length} packed exports, private-path refusal, browser/Worker graph and canonical contracts.`
	)
} finally {
	await rm(temporary, { recursive: true, force: true })
}
