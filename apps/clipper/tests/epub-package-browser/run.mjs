import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { bookFiles, hostileHtml } from '../epub-parser-comparison/fixtures.mjs'

const source = dirname(fileURLToPath(import.meta.url))
const webRequire = createRequire(new URL('../../apps/web/package.json', import.meta.url))
const coordinatorRequire = createRequire(new URL('../../package.json', import.meta.url))
const epubRequire = createRequire(
	new URL('../../../../packages/epub/package.json', import.meta.url)
)
const { build } = await import(pathToFileURL(webRequire.resolve('vite')).href)
const { jazzWorkerOptions } = await import(
	pathToFileURL(webRequire.resolve('delightful-local-first/backend/jazz/worker-build')).href
)
const browserModule = await import(
	pathToFileURL(coordinatorRequire.resolve('@playwright/test')).href
)
const browsers = browserModule.default ?? browserModule
const { ZipWriter, Uint8ArrayWriter, Uint8ArrayReader } = await import(
	pathToFileURL(epubRequire.resolve('@zip.js/zip.js')).href
)
const root = await mkdtemp(join(tmpdir(), 'clipper-epub-package-'))
const artifacts = join(source, '../../test-results/epub-package-browser')
const report = { sources: [], packed: false, browsers: {}, network: {} }
const emit = (kind, value) => console.info(`EPUB_PACKAGE ${kind} ${JSON.stringify(value)}`)
const run = promisify(execFile)
let server
async function zip(files) {
	const writer = new ZipWriter(new Uint8ArrayWriter())
	for (const [path, content] of Object.entries(files)) {
		const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content
		await writer.add(path, new Uint8ArrayReader(bytes), { level: path === 'mimetype' ? 0 : 6 })
	}
	return writer.close()
}
try {
	// Install the actual tarball in an independent consumer with approved, pinned dependencies.
	const packed = join(root, 'packed')
	await mkdir(packed)
	await run('pnpm', ['pack', '--pack-destination', packed], {
		cwd: join(source, '../../../../packages/epub')
	})
	await writeFile(
		join(packed, 'package.json'),
		JSON.stringify({
			private: true,
			type: 'module',
			dependencies: { 'delightful-epub': 'file:./delightful-epub-0.0.0.tgz', typescript: '6.0.3' }
		})
	)
	await run('pnpm', ['install', '--prefer-offline', '--ignore-scripts'], { cwd: packed })
	await writeFile(
		join(packed, 'consumer.ts'),
		`import { epubPreparationMachine, preparationOutcomeSchema, type EpubPreparationInput } from "delightful-epub";
import { preparedChapterResourcePaths } from "delightful-epub/prepared";
const input: EpubPreparationInput = {file: new Blob()};
const paths = preparedChapterResourcePaths('<img data-epub-resource="OPS/pixel.png">');
if (paths.length !== 1 || paths[0] !== 'OPS/pixel.png') throw new Error('Prepared export contract failed');
console.log(epubPreparationMachine.id, preparationOutcomeSchema.parse({kind:"failed",code:"invalidBook"}), input.file.size);`
	)
	await run(
		'pnpm',
		[
			'exec',
			'tsc',
			'--strict',
			'--skipLibCheck',
			'--module',
			'NodeNext',
			'--target',
			'ES2023',
			'--outDir',
			'out',
			'consumer.ts'
		],
		{ cwd: packed }
	)
	await run('node', ['out/consumer.js'], { cwd: packed })
	report.packed = true
	emit('packed', { passed: true })
	await build({
		configFile: false,
		base: './',
		root: source,
		logLevel: 'warn',
		worker: jazzWorkerOptions(),
		build: { outDir: join(root, 'dist'), emptyOutDir: true, target: 'es2022' }
	})
	const cases = []
	for (const version of [2, 3])
		cases.push({
			name: `authored-epub${version}`,
			bytes: await zip(bookFiles(version)),
			expected: 'prepared',
			authored: true
		})
	const hostile = bookFiles(3)
	hostile['OPS/Text/one.xhtml'] =
		`<html><head><title>Not chapter text</title></head><body>${hostileHtml}<img src="../Images/pixel.bin"><a href="two.xhtml#café">Next</a></body></html>`
	cases.push({ name: 'hostile-markup', bytes: await zip(hostile), expected: 'prepared' })
	const missingNav = bookFiles(3)
	delete missingNav['OPS/nav.xhtml']
	cases.push({
		name: 'missing-navigation',
		bytes: await zip(missingNav),
		expected: 'failed',
		limits: { processingMs: 1000 }
	})
	cases.push({
		name: 'prefixed-opf-known-limit',
		bytes: await zip(bookFiles(3, true)),
		expected: 'failed',
		limits: { processingMs: 1000 }
	})
	cases.push({ name: 'invalid-archive', bytes: new Uint8Array([1, 2, 3]), expected: 'failed' })
	cases.push({
		name: 'archive-limit',
		bytes: cases[0].bytes,
		expected: 'failed',
		code: 'limitExceeded',
		limits: { archiveBytes: 16 }
	})
	cases.push({
		name: 'expansion-limit',
		bytes: cases[0].bytes,
		expected: 'failed',
		code: 'limitExceeded',
		limits: { expandedBytes: 256 }
	})
	cases.push({
		name: 'cancel',
		bytes: cases[0].bytes,
		expected: 'failed',
		code: 'canceled',
		cancel: true
	})
	const realBooks = [
		[
			'epubjs-alice',
			'https://raw.githubusercontent.com/futurepress/epub.js/eee359d0790002115a1156a9833c54f4bcd44c1d/test/fixtures/alice.epub'
		],
		[
			'idpf-moby-dick',
			'https://github.com/IDPF/epub3-samples/releases/download/20230704/moby-dick.epub'
		],
		[
			'idpf-childrens-literature',
			'https://github.com/IDPF/epub3-samples/releases/download/20230704/childrens-literature.epub'
		]
	]
	for (const [name, url] of realBooks) {
		const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
		if (!response.ok) throw new Error(`Book download failed ${name}: ${response.status}`)
		const bytes = new Uint8Array(await response.arrayBuffer())
		const evidence = {
			name,
			url,
			bytes: bytes.length,
			sha256: createHash('sha256').update(bytes).digest('hex')
		}
		report.sources.push(evidence)
		emit('source', evidence)
		cases.push({ name, bytes, expected: 'prepared', corpus: true })
	}
	server = createServer(async (request, response) => {
		try {
			const path = new URL(request.url, 'http://localhost').pathname
			const file = join(root, 'dist', path === '/' ? 'index.html' : path)
			response.setHeader(
				'content-type',
				extname(file) === '.html' ? 'text/html' : 'text/javascript'
			)
			response.end(await readFile(file))
		} catch {
			response.writeHead(404).end()
		}
	})
	await new Promise((resolve, reject) => {
		server.once('error', reject)
		server.listen(0, '127.0.0.1', resolve)
	})
	const address = server.address()
	if (!address || typeof address === 'string') throw new Error('No fixture port')
	const failures = []
	for (const browserName of ['chromium', 'firefox', 'webkit']) {
		const browser = await browsers[browserName].launch()
		try {
			const page = await browser.newPage()
			const network = []
			page.on('request', (request) => {
				if (new URL(request.url()).origin !== `http://127.0.0.1:${address.port}`)
					network.push(request.url())
			})
			await page.goto(`http://127.0.0.1:${address.port}/`)
			await page.waitForFunction(() => typeof window.prepareEpub === 'function')
			report.browsers[browserName] = []
			for (const scenario of ['prepared', 'invalid', 'cancel']) {
				const bytes = scenario === 'invalid' ? [1, 2, 3] : [...cases[0].bytes]
				const result = await page.evaluate(
					({ bytes, cancel }) => window.superviseEpub(bytes, cancel),
					{ bytes, cancel: scenario === 'cancel' }
				)
				assert.equal(result.windowPresent, false)
				if (scenario === 'prepared') {
					assert.equal(result.result.kind, 'failed')
					assert.equal(result.result.code, 'storageFailed')
					assert.equal(result.staged.chapters, 2)
					assert.equal(result.staged.bytes, bytes.length)
					assert.equal(
						result.staged.archiveHash,
						createHash('sha256').update(new Uint8Array(bytes)).digest('hex')
					)
				} else {
					assert.equal(result.result.kind, scenario === 'cancel' ? 'cancelled' : 'failed')
					assert.equal(result.staged, undefined)
				}
				const evidence = {
					fixture: `import-owner-${scenario}`,
					passed: true,
					kind: result.result.kind
				}
				report.browsers[browserName].push(evidence)
				emit('result', { browser: browserName, ...evidence })
			}
			for (const entry of cases) {
				try {
					const result = await page.evaluate(
						({ bytes, limits, cancel, transport }) =>
							window.prepareEpub(bytes, limits, cancel, transport),
						{
							bytes: [...entry.bytes],
							limits: entry.limits,
							cancel: entry.cancel,
							transport: entry.corpus === true && browserName === 'chromium'
						}
					)
					if (result.transported) {
						const corpus = join(artifacts, 'books')
						await mkdir(corpus, { recursive: true })
						await writeFile(join(corpus, `${entry.name}.json`), JSON.stringify(result.transported))
						await writeFile(join(corpus, `${entry.name}.epub`), entry.bytes)
					}
					assert.equal(result.kind, entry.expected)
					if (entry.code) assert.equal(result.code, entry.code)
					if (result.kind === 'prepared') {
						assert.ok(result.chapters.length > 0)
						assert.ok(result.chapters.some((chapter) => chapter.text.length > 0))
						for (const chapter of result.chapters) {
							assert.equal(chapter.textAgreement, true, `${chapter.path} reader coordinates`)
							assert.equal(chapter.fragmentAgreement, true, `${chapter.path} fragments`)
							assert.equal(chapter.unsafe, 0, `${chapter.path} active content`)
							assert.equal(chapter.unsafeLinks, 0, `${chapter.path} links`)
							for (const path of chapter.images)
								assert.ok(
									result.resources.some((resource) => resource.path === path && resource.bytes > 0)
								)
						}
						if (entry.authored) {
							assert.equal(result.metadata.title, 'Comparison & Café')
							assert.deepEqual(
								result.chapters.map((chapter) => chapter.path),
								['OPS/Text/two.xhtml', 'OPS/Text/one.xhtml']
							)
							assert.equal(result.chapters[1].text, 'First\n\nHello 😀 & café.\nNext')
							assert.deepEqual(result.chapters[1].links, [
								{ path: 'OPS/Text/two.xhtml', fragment: 'epub-café' }
							])
							assert.equal(result.navigation[0].path, 'OPS/Text/two.xhtml')
							assert.equal(result.navigation[0].fragment, 'café')
							assert.equal(result.resources.length, 1)
						}
					}
					const evidence = {
						fixture: entry.name,
						passed: true,
						kind: result.kind,
						code: result.code,
						title: result.metadata?.title,
						chapters: result.chapters?.length,
						resources: result.resources?.length
					}
					report.browsers[browserName].push(evidence)
					emit('result', { browser: browserName, ...evidence })
				} catch (error) {
					const evidence = {
						browser: browserName,
						fixture: entry.name,
						passed: false,
						error: error.message
					}
					failures.push(evidence)
					report.browsers[browserName].push(evidence)
					emit('result', evidence)
				}
			}
			report.network[browserName] = network
			assert.deepEqual(network, [], 'Parser must not fetch external resources')
		} finally {
			await browser.close()
		}
	}
	assert.deepEqual(failures, [], 'EPUB package/browser qualification failures')
	emit('complete', {
		passed: true,
		scenarios: cases.length + 3,
		browsers: Object.keys(report.browsers)
	})
} finally {
	await mkdir(artifacts, { recursive: true })
	await writeFile(join(artifacts, 'report.json'), JSON.stringify(report, null, 2))
	if (server) await new Promise((resolve) => server.close(resolve))
	await rm(root, { recursive: true, force: true })
}
