import assert from 'node:assert/strict'
import { execFile as execute } from 'node:child_process'
import {
	mkdtemp,
	mkdir,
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
import { build } from 'vite'
import type { Plugin } from 'vite'
import { z } from 'zod'

const execFile = promisify(execute)
const web = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const coordinator = resolve(web, '../..')
const manifest = z
	.object({
		name: z.literal('@delightful-clipper/web'),
		exports: z.record(z.string(), z.object({ types: z.string(), default: z.string() }))
	})
	.parse(JSON.parse(await readFile(join(web, 'package.json'), 'utf8')))
async function checkProductionImports(directory: string): Promise<void> {
	for (const entry of await readdir(directory, { withFileTypes: true })) {
		const path = join(directory, entry.name)
		if (entry.isDirectory()) await checkProductionImports(path)
		else if (/\.(ts|svelte)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) {
			assert.doesNotMatch(
				await readFile(path, 'utf8'),
				/\.\.\/[^'"\n]*web\/src\//,
				`Private web import in ${path}`
			)
		}
	}
}
await checkProductionImports(join(coordinator, 'apps/extension/src'))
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

	for (const file of inventory.split('\n')) {
		assert(
			!/(?:^package\/(?:\.env|\.netlify|\.svelte-kit|src\/routes))|\.(?:test|spec)\.|test-support\.|\/fixtures\/|src\/lib\/server\//.test(
				file
			),
			`Unexpected packed file: ${file}`
		)
	}

	const consumer = join(temporary, 'consumer')
	const packed = join(consumer, 'node_modules/@delightful-clipper/web')
	await mkdir(packed, { recursive: true })
	await execFile('tar', ['-xzf', tarball, '--strip-components=1', '-C', packed])
	await symlink(join(web, 'node_modules'), join(packed, 'node_modules'), 'dir')
	await writeFile(join(consumer, 'package.json'), JSON.stringify({ type: 'module' }))
	const resolver = createRequire(join(consumer, 'consumer.cjs'))
	for (const [subpath, entry] of Object.entries(manifest.exports)) {
		assert(!subpath.includes('*'), 'Shared exports must be explicit')
		const name = manifest.name + subpath.slice(1)
		assert.equal(
			await realpath(resolver.resolve(name)),
			await realpath(join(packed, entry.default))
		)
		await readFile(join(packed, entry.types))
	}
	assert.throws(() => resolver.resolve('@delightful-clipper/web/src/lib/backend/jazz/account.ts'), {
		code: 'ERR_PACKAGE_PATH_NOT_EXPORTED'
	})
	const entry = join(consumer, 'index.ts')
	await writeFile(
		entry,
		`
import Application from '@delightful-clipper/web/application'
import { accountInput, existingAccountInput } from '@delightful-clipper/web/jazz/account'
import { createClipperAccountStore } from '@delightful-clipper/web/jazz/account-store'
import { openApplicationClient } from '@delightful-clipper/web/worker/client'
import { serveApplicationWorker } from '@delightful-clipper/web/worker/serve'
import { selectIdentityCommandScope } from '@delightful-clipper/web/worker/identity-scope'
import { createApplicationReadinessMachine } from '@delightful-clipper/web/workflow/application'
import { libraryMachine } from '@delightful-clipper/web/workflow/library'
export { Application, accountInput, existingAccountInput, createClipperAccountStore, openApplicationClient, serveApplicationWorker, selectIdentityCommandScope, createApplicationReadinessMachine, libraryMachine }
`
	)
	const guard: Plugin = {
		name: 'qualify-packed-clipper-boundary',
		generateBundle(_options, bundle) {
			for (const output of Object.values(bundle)) {
				if (output.type !== 'chunk') continue
				for (const module of Object.keys(output.modules)) {
					assert(!module.startsWith(join(web, 'src')), 'Packed consumer loaded original web source')
					assert(
						!module.startsWith(join(packed, 'src/lib/server')),
						'Server code leaked into shared browser API'
					)
					assert(
						!module.startsWith(join(packed, 'src/routes')),
						'SvelteKit routes leaked into shared browser API'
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
			lib: { entry, formats: ['es'], fileName: 'shared-consumer' },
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
if (normalizedSource('https://example.invalid/article#section') !== 'https://example.invalid/article') throw new Error('Shared URL identity changed')
if (!saveArticleRequestSchema.safeParse({ url: 'https://example.invalid/article' }).success) throw new Error('Shared capture request rejected')
if (webUrlSchema.safeParse('javascript:alert(1)').success) throw new Error('Unsafe URL accepted')
if (!action('restore', 'account')) throw new Error('Shared localization unavailable')
`
	)
	const contractOutput = join(temporary, 'contracts')
	await build({
		root: consumer,
		configFile: false,
		logLevel: 'warn',
		build: {
			outDir: contractOutput,
			emptyOutDir: true,
			lib: { entry: contracts, formats: ['es'], fileName: () => 'contracts.mjs' },
			rollupOptions: { input: contracts }
		}
	})
	await execFile(process.execPath, [join(contractOutput, 'contracts.mjs')])
	console.log(
		`Qualified ${Object.keys(manifest.exports).length} packed Clipper exports, private-path refusal, browser graph and canonical contract behavior.`
	)
} finally {
	await rm(temporary, { recursive: true, force: true })
}
