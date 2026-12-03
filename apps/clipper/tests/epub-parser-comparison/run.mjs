import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createRequire } from 'node:module'
import { mkdtemp, writeFile, readFile, cp, mkdir, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createServer } from 'node:http'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { bookFiles, hostileHtml, xmlNamespaces } from './fixtures.mjs'

// The user's 2026-12-01 approval covers temporary candidate installs and this
// isolated browser comparison. No application manifest/lockfile is modified.
const run = promisify(execFile)
const source = dirname(fileURLToPath(import.meta.url))
const webRequire = createRequire(new URL('../../apps/web/package.json', import.meta.url))
const coordinatorRequire = createRequire(new URL('../../package.json', import.meta.url))
const { build } = await import(pathToFileURL(webRequire.resolve('vite')).href)
const { jazzWorkerOptions } = await import(
	pathToFileURL(webRequire.resolve('delightful-local-first/backend/jazz/worker-build')).href
)
const browserModule = await import(
	pathToFileURL(coordinatorRequire.resolve('@playwright/test')).href
)
const browsers = browserModule.default ?? browserModule
const root = await mkdtemp(join(tmpdir(), 'clipper-epub-comparison-'))
const report = { node: process.version, packages: {}, builds: {}, browsers: {} }
const artifacts = join(process.cwd(), 'test-results/epub-parser-comparison')
const emit = (kind, value) => console.info(`EPUB_COMPARISON ${kind} ${JSON.stringify(value)}`)
let server
try {
	const dependencies = {
		'@zip.js/zip.js': '2.25.1',
		saxes: '6.0.0',
		'hast-util-from-html': '2.1.0',
		'hast-util-sanitize': '5.0.2',
		'hast-util-to-html': '9.0.7',
		epubjs: '0.3.93',
		'@storyteller/epub': '1.1.1',
		fflate: '0.8.3',
		jszip: '3.10.1',
		'sanitize-html': '2.18.1',
		'fast-xml-parser': '5.12.1'
	}
	const latestDom = await run('npm', ['view', '@xmldom/xmldom', 'version'], { timeout: 30000 })
	const epubTags = await run('npm', ['view', 'epubjs', 'dist-tags', '--json'], { timeout: 30000 })
	emit('epubjs-dist-tags', JSON.parse(epubTags.stdout))
	dependencies['@xmldom/xmldom'] = latestDom.stdout.trim()
	await writeFile(
		join(root, 'package.json'),
		JSON.stringify({ private: true, type: 'module', dependencies })
	)
	await run('npm', ['install', '--ignore-scripts', '--no-fund', '--no-audit'], {
		cwd: root,
		timeout: 180000,
		maxBuffer: 5 * 1024 * 1024
	})
	const lock = await readFile(join(root, 'package-lock.json'), 'utf8')
	const parsed = JSON.parse(lock)
	report.packages = Object.fromEntries(
		Object.entries(parsed.packages)
			.filter(([path]) => path)
			.map(([path, entry]) => [
				path,
				{ version: entry.version, license: entry.license, integrity: entry.integrity }
			])
	)
	report.lockSha256 = createHash('sha256').update(lock).digest('hex')
	emit('packages', {
		direct: dependencies,
		resolvedPackages: Object.keys(report.packages).length,
		lockSha256: report.lockSha256
	})
	try {
		const result = await run('npm', ['audit', '--json'], {
			cwd: root,
			timeout: 60000,
			maxBuffer: 5 * 1024 * 1024
		})
		report.audit = JSON.parse(result.stdout)
	} catch (error) {
		if (typeof error.stdout !== 'string' || !error.stdout.trim().startsWith('{')) throw error
		report.audit = JSON.parse(error.stdout)
	}
	emit('audit', report.audit)
	await cp(join(source, 'candidates.mjs'), join(root, 'candidates.mjs'))
	const requireCandidates = createRequire(join(root, 'package.json'))
	const { zipSync, strToU8 } = await import(pathToFileURL(requireCandidates.resolve('fflate')).href)
	const makeZip = (files) =>
		zipSync(
			Object.fromEntries(
				Object.entries(files).map(([path, data]) => {
					const bytes = typeof data === 'string' ? strToU8(data) : data
					return [path, path === 'mimetype' ? [bytes, { level: 0 }] : bytes]
				})
			),
			{ level: 6 }
		)
	const books = [
		['epub2', bookFiles(2)],
		['epub3', bookFiles(3)],
		['epub3-prefixed-opf', bookFiles(3, true)]
	]
	const missingNav = bookFiles(3)
	delete missingNav['OPS/nav.xhtml']
	books.push(['missing-nav', missingNav])
	const archiveBytes = makeZip({
		'small.txt': 'small',
		'large.txt': 'A'.repeat(4 * 1024 * 1024),
		'nested/é.txt': 'nested'
	})
	const candidates = {
		utilityBook: books.map(([name, files]) => ({ name, bytes: makeZip(files) })),
		epubjsBook: books.map(([name, files]) => ({ name, bytes: makeZip(files) })),
		storytellerBook: books.map(([name, files]) => ({ name, bytes: makeZip(files) })),
		zipArchive: [{ name: '4MiB-expanded', bytes: archiveBytes }],
		fflateArchive: [{ name: '4MiB-expanded', bytes: archiveBytes }],
		jszipArchive: [{ name: '4MiB-expanded', bytes: archiveBytes }],
		hast: [{ name: 'active-content-and-fragments', html: hostileHtml }],
		sanitizeHtml: [{ name: 'active-content-and-fragments', html: hostileHtml }],
		saxesXml: [{ name: 'namespace-identity', xml: xmlNamespaces }],
		xmldomXml: [{ name: 'namespace-identity', xml: xmlNamespaces }],
		fastXml: [{ name: 'namespace-identity', xml: xmlNamespaces }]
	}
	for (const name of Object.keys(candidates)) {
		const folder = join(root, name)
		await mkdir(folder)
		await writeFile(
			join(folder, 'index.html'),
			'<!doctype html><title>EPUB research fixture</title><script type="module" src="./main.mjs"></script>'
		)
		await writeFile(
			join(folder, 'main.mjs'),
			'globalThis.start = () => new Worker(new URL("./entry.mjs", import.meta.url), { type: "module" })'
		)
		await writeFile(
			join(folder, 'entry.mjs'),
			`import { ${name}, execute } from '../candidates.mjs'; self.onmessage = async ({data}) => self.postMessage(await execute(${name}, data));`
		)
		try {
			const modules = new Set()
			await build({
				configFile: false,
				base: './',
				root: folder,
				logLevel: 'warn',
				worker: {
					...jazzWorkerOptions(),
					plugins: () => [
						{
							name: 'epub-comparison-module-evidence',
							generateBundle(_options, bundle) {
								for (const chunk of Object.values(bundle)) {
									if (chunk.type !== 'chunk') continue
									for (const id of Object.keys(chunk.modules)) {
										if (id.includes('/node_modules/'))
											modules.add(id.slice(id.lastIndexOf('/node_modules/') + 14))
									}
								}
							}
						}
					]
				},
				build: { outDir: join(root, 'dist', name), minify: true, target: 'es2022' }
			})
			const files = []
			for (const path of await readdir(join(root, 'dist', name, 'assets'))) {
				const content = await readFile(join(root, 'dist', name, 'assets', path))
				files.push({ path, bytes: content.length, gzipBytes: gzipSync(content).length })
			}
			const includedPackages = [
				...new Set(
					[...modules].map((id) =>
						id
							.split('/')
							.slice(0, id.startsWith('@') ? 2 : 1)
							.join('/')
					)
				)
			].sort()
			report.builds[name] = { ok: true, files, includedPackages, includedModuleCount: modules.size }
		} catch (error) {
			report.builds[name] = { ok: false, error: error.message }
		}
		emit('build', { name, ...report.builds[name] })
	}
	server = createServer(async (request, response) => {
		try {
			const path = new URL(request.url, 'http://localhost').pathname
			if (path.includes('..')) throw new Error('Invalid fixture path')
			const file = join(root, 'dist', path.endsWith('/') ? `${path}index.html` : path)
			response.setHeader(
				'content-type',
				extname(file) === '.html' ? 'text/html' : 'text/javascript'
			)
			response.end(await readFile(file))
		} catch {
			response.writeHead(404)
			response.end()
		}
	})
	await new Promise((resolve, reject) => {
		server.once('error', reject)
		server.listen(0, '127.0.0.1', resolve)
	})
	const address = server.address()
	if (!address || typeof address === 'string') throw new Error('Missing fixture port')
	for (const browserName of ['chromium', 'firefox', 'webkit']) {
		const browser = await browsers[browserName].launch()
		try {
			const page = await browser.newPage()
			report.browsers[browserName] = []
			for (const [name, inputs] of Object.entries(candidates)) {
				if (!report.builds[name].ok) continue
				await page.goto(`http://127.0.0.1:${address.port}/${name}/`)
				await page.waitForFunction(() => typeof globalThis.start === 'function')
				for (const input of inputs) {
					const result = await page.evaluate(
						async ({ input }) => {
							if (input.bytes) input.bytes = new Uint8Array(input.bytes)
							const worker = globalThis.start()
							try {
								return await new Promise((resolve) => {
									const timer = setTimeout(
										() => resolve({ ok: false, error: 'timeout-5000ms' }),
										5000
									)
									worker.onmessage = ({ data }) => {
										clearTimeout(timer)
										const prepared = data.result?.prepared ?? data.result
										if (prepared?.html) {
											const doc = new DOMParser().parseFromString(prepared.html, 'text/html')
											const unsafeUrls = [...doc.querySelectorAll('[src],[href]')].flatMap((node) =>
												[...node.attributes].flatMap((attribute) => {
													if (!['src', 'href'].includes(attribute.name)) return []
													try {
														const protocol = new URL(
															attribute.value,
															'https://epub-fixture.invalid/'
														).protocol
														return (attribute.name === 'href'
															? ['http:', 'https:', 'mailto:']
															: ['http:', 'https:']
														).includes(protocol)
															? []
															: [attribute.value]
													} catch {
														return [attribute.value]
													}
												})
											)
											data.oracle = {
												text: doc.body.textContent,
												textAgreement:
													typeof prepared.text === 'string'
														? prepared.text === doc.body.textContent
														: null,
												unsafeUrls,
												unsafe: [
													...doc.querySelectorAll(
														'script,style,iframe,svg,form,input,[onerror],[onclick]'
													)
												].length,
												ids: [...doc.querySelectorAll('[id]')].map((n) => n.id),
												hrefs: [...doc.querySelectorAll('a')].map((n) => n.getAttribute('href'))
											}
										}
										resolve(data)
									}
									worker.onerror = (event) => {
										event.preventDefault()
										clearTimeout(timer)
										resolve({ ok: false, error: event.message })
									}
									worker.postMessage(input)
								})
							} finally {
								worker.terminate()
							}
						},
						{ input: { ...input, ...(input.bytes ? { bytes: [...input.bytes] } : {}) } }
					)
					const row = { name, fixture: input.name, ...result }
					report.browsers[browserName].push(row)
					emit('result', { browser: browserName, ...row })
				}
			}
		} finally {
			await browser.close()
		}
	}
	await mkdir(artifacts, { recursive: true })
	await writeFile(join(artifacts, 'report.json'), JSON.stringify(report, null, 2))
	await writeFile(join(artifacts, 'package-lock.json'), lock)
	const referenceFailures = Object.entries(report.browsers).flatMap(([browser, rows]) =>
		rows
			.filter((row) => {
				if (row.name === 'hast')
					return (
						!row.ok ||
						row.oracle?.unsafe !== 0 ||
						row.oracle?.unsafeUrls.length !== 0 ||
						row.oracle?.textAgreement !== true
					)
				if (row.name !== 'utilityBook') return false
				if (row.fixture === 'missing-nav') return row.ok
				return (
					!row.ok ||
					row.result.title !== 'Comparison & Café' ||
					JSON.stringify(row.result.spine) !==
						JSON.stringify(['Text/two.xhtml', 'Text/one.xhtml']) ||
					row.result.prepared.text !== 'FirstHello 😀 & café.Next' ||
					row.oracle?.textAgreement !== true ||
					row.oracle?.unsafeUrls.length !== 0
				)
			})
			.map((row) => ({ browser, name: row.name, fixture: row.fixture }))
	)
	emit('reference-checks', { passed: referenceFailures.length === 0, failures: referenceFailures })
	emit('complete', {
		browsers: Object.keys(report.browsers),
		report: 'test-results/epub-parser-comparison/report.json'
	})
	if (referenceFailures.length)
		throw new Error('Reference import/sanitizer probes failed; see comparison evidence')
} finally {
	if (server) await new Promise((resolve) => server.close(resolve))
	await rm(root, { recursive: true, force: true })
}
