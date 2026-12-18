import { openArticleActions } from '../article-actions.js'
import { expectLibrarySynced, readRecoveryPhrase, restoreAccount } from '../account-ui.js'
import { closeLibraryPopovers, openLibrarySearch, openLibraryFilters } from '../library-popovers.js'
import { openAddLink } from '../add-link.js'
import { readingControls, closeReadingControls, visibleReadingParagraph } from '../reader-ui.js'
import { app } from '../../src/lib/backend/jazz/jazz.generated.js'
import { storedResumePositionSchema } from '../../src/lib/reader/schema.js'
import { diagnosticText } from '../../src/lib/diagnostics/machines.js'
import { test, expect, chromium, firefox, webkit } from '@playwright/test'
import type { Page, BrowserContext } from '@playwright/test'
import { createHash } from 'node:crypto'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startJazzAuthority } from '../jazz-authority.js'
import { staticShellServer } from './server.js'
const buildA = fileURLToPath(new URL('../../.offline-test-builds/a/', import.meta.url))
const buildB = fileURLToPath(new URL('../../.offline-test-builds/b/', import.meta.url))
const prefix = 'delightful-clipper-shell-v1-'
const fullExcerpt = 'Exact offline shell text café 🦊. '.repeat(200)
const savedMetadata = {
	excerpt: fullExcerpt,
	author: 'Ada Example',
	siteName: 'Example Journal',
	publishedTime: '2026-10-02T12:30:00+02:00',
	lang: 'ar',
	dir: 'rtl',
	featuredImageUrl: 'https://example.com/offline-cover.png'
}
const ui = staticShellServer(buildA)
let authority: Awaited<ReturnType<typeof startJazzAuthority>>,
	dataDir: string,
	authorityUp = false
async function startAuthority() {
	if (authorityUp) return
	authority = await startJazzAuthority({ port: 5191, origin: 'http://127.0.0.1:5190', dataDir })
	await ui.useJazz(authority.backend)
	authorityUp = true
}
async function stopAuthority() {
	if (authorityUp) {
		await authority.stop()
		authorityUp = false
	}
}
async function clearHttpCache(page: Page) {
	const cdp = await page.context().newCDPSession(page)
	await cdp.send('Network.enable')
	await cdp.send('Network.clearBrowserCache')
	await cdp.detach()
}
async function ready(page: Page) {
	await expect
		.poll(
			() =>
				page.evaluate(async () => {
					const registration = await navigator.serviceWorker.getRegistration()
					return registration?.active?.state === 'activated'
				}),
			{ timeout: 45000 }
		)
		.toBe(true)
}
async function fixtureArticle(page: Page, beforeExtract?: () => Promise<void>) {
	const imageData = await page.evaluate(() => {
		const canvas = document.createElement('canvas')
		canvas.width = 16
		canvas.height = 8
		canvas.getContext('2d')!.fillRect(0, 0, 16, 8)
		return canvas.toDataURL('image/png').split(',')[1]!
	})
	const readingParagraphs = Array.from(
		{ length: 60 },
		(_, index) =>
			`<p>Paragraph ${index + 1}. ${'Saved offline reading context café 🦊. '.repeat(14)}</p>`
	).join('')
	await page.route('**/api/capture/*', async (route) => {
		if (route.request().url().endsWith('/asset')) {
			await route.fulfill({
				status: 200,
				contentType: 'image/png',
				body: Buffer.from(imageData, 'base64')
			})
			return
		}
		const input: { operationId: string; url: string } = route.request().postDataJSON()
		const base = { operationId: input.operationId, finalUrl: 'https://example.com/offline' }
		if (route.request().url().endsWith('/extract')) await beforeExtract?.()
		await route.fulfill({
			json: route.request().url().endsWith('/resolve')
				? base
				: {
						...base,
						provenance: {
							submittedUrl: input.url,
							redirects: [],
							resolvedAt: new Date().toISOString()
						},
						candidate: {
							title: 'Completely offline article',
							...savedMetadata,
							text:
								'Exact offline shell text café 🦊 ' +
								readingParagraphs.replace(/<[^>]*>/g, ' ') +
								' const offlineAnswer = 42;',
							html:
								'<img alt="Offline image fixture" data-clipper-image="https%3A%2F%2Fexample.com%2Foffline.png"><h3>Offline structure</h3><details><summary>Offline diagram</summary><svg viewBox="0 0 100 100"><title>Chart</title><path d="M0 0 L10 10" stroke="red"/></svg></details><p>Exact offline shell text café 🦊 <a href="#fn1">Citation</a></p>' +
								readingParagraphs +
								'<pre><code class="language-js">const offlineAnswer = 42;</code></pre>' +
								'<ol><li id="fn1">Offline footnote</li></ol>',
							assetCandidates: [],
							partialEvidence: [],
							parserVersion: 'fixture',
							normalizationVersion: '1'
						}
					}
		})
	})
}
test.beforeAll(async () => {
	dataDir = await mkdtemp(join(tmpdir(), 'clipper-offline-authority-'))
	await startAuthority()
	await ui.start()
})
test.beforeEach(async () => {
	ui.setRoot(buildA)
	ui.failRoot(false)
	ui.failWorker(false)
	ui.requests.length = 0
	await ui.start()
	await startAuthority()
})
test.afterAll(async () => {
	await ui.stop()
	await stopAuthority()
	await rm(dataDir, { recursive: true, force: true })
})

for (const [engine, browserType] of Object.entries({ chromium, firefox, webkit })) {
	test(`production worker provisions a fresh local library without authority in ${engine}`, async () => {
		const existing = new Set((await authority.backend.db.all(app.libraries)).map((row) => row.id))
		// Stop the actual SDK authority before this empty browser profile exists.
		await stopAuthority()
		const browser = await browserType.launch({ headless: true })
		try {
			const page = await browser.newPage()
			await page.goto('http://127.0.0.1:5190')
			await ready(page)
			await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
			await expect(page.getByRole('button', { name: 'Create account', exact: true })).toHaveCount(0)
			const phrase = await readRecoveryPhrase(page)
			expect(
				phrase.trim().length,
				'Fresh native identity exposes recovery material'
			).toBeGreaterThan(0)
			await page.reload()
			await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
			const retained = await readRecoveryPhrase(page)
			expect(retained === phrase, 'Offline first-use must retain its native identity').toBe(true)
			await startAuthority()
			// Reloading existing provenance has no new bootstrap-success announcement.
			// Observe the serving authority's actual new root instead.
			await expect
				.poll(async () =>
					(await authority.backend.db.all(app.libraries))
						.filter((row) => !existing.has(row.id))
						.map((row) => ({ canonical: row.id === row.ownerId, version: row.bootstrapVersion }))
				)
				.toEqual([{ canonical: true, version: '1' }])
		} finally {
			await browser.close()
			await startAuthority()
		}
	})
}

test('production shell survives abrupt application worker termination and a full offline restart, then syncs to a restored profile', async ({
	browser
}, info) => {
	const profile = await mkdtemp(join(tmpdir(), 'clipper-full-offline-'))
	let context = await chromium.launchPersistentContext(profile, { headless: true })
	const independent = await browser.newContext()
	const diagnostics: { realm: string; message: string }[] = []
	const observe = (context: BrowserContext, realm: string) => {
		context.on('console', (message) => {
			if (message.type() === 'error' || message.type() === 'warning')
				diagnostics.push({ realm, message: diagnosticText(message.text()) })
		})
		context.on('weberror', (error) =>
			diagnostics.push({ realm, message: diagnosticText(error.error().message) })
		)
	}
	observe(context, 'source')
	observe(independent, 'restored')
	try {
		// Retain only the test's real application worker so termination skips its
		// SHUTDOWN protocol. Production asset caching remains completely unchanged.
		await context.addInitScript(() => {
			const NativeWorker = window.Worker
			window.Worker = new Proxy(NativeWorker, {
				construct(target, args) {
					const worker = Reflect.construct(target, args)
					if (!(worker instanceof NativeWorker)) throw new Error('Missing native worker')
					if (String(args[0]).includes('application.worker'))
						Reflect.set(globalThis, 'offlineApplicationWorker', worker)
					return worker
				}
			})
		})
		const page = await context.newPage()
		await clearHttpCache(page)
		await fixtureArticle(page, stopAuthority)
		const started = performance.now()
		await page.goto('http://127.0.0.1:5190')
		await ready(page)
		const preparedMs = Math.round(performance.now() - started)
		await expectLibrarySynced(page)
		const wasmRequests = ui.requests.filter((request) => request.path.endsWith('.wasm'))
		expect(wasmRequests.map((request) => request.path)).toEqual(
			expect.arrayContaining([
				expect.stringMatching(/jazz_wasm_bg[.][^/]+[.]wasm$/),
				expect.stringMatching(/jazz_wasm_plain_bg[.][^/]+[.]wasm$/)
			])
		)
		expect(wasmRequests).toHaveLength(2)
		console.info(
			JSON.stringify({
				coldShellPreparedMs: preparedMs,
				wasmNetworkRequests: wasmRequests.length,
				wasmBytes: wasmRequests.reduce((total, request) => total + request.bytes, 0)
			})
		)
		const phrase = await readRecoveryPhrase(page)
		const restored = await independent.newPage()
		await restored.goto('http://127.0.0.1:5190')
		await ready(restored)
		await restoreAccount(restored, phrase)
		await expect(
			restored.getByRole('region', { name: 'Saved articles', exact: true })
		).toBeVisible()
		await openAddLink(page)
		await page.getByLabel('Article URL', { exact: true }).fill('https://example.com/offline')
		await page
			.getByRole('dialog', { name: 'Add link', exact: true })
			.getByRole('button', { name: 'Add link', exact: true })
			.click()

		await page.evaluate(async () => {
			await fetch('/api/private-probe', { headers: { Authorization: 'Bearer private-fixture' } })
		})
		const cachePaths = await page.evaluate(async () => {
			const paths: string[] = []
			for (const name of await caches.keys())
				for (const request of await (await caches.open(name)).keys())
					paths.push(new URL(request.url).pathname)
			return paths
		})
		// The public PWA manifest/icons ship in static/ alongside the immutable shell.
		// Keep an exact allow-list so a cached private/API response still fails.
		expect(
			cachePaths.filter((path) => path !== '/' && !path.startsWith('/_app/immutable/')).sort()
		).toEqual(
			[
				'/apple-touch-icon.png',
				'/favicon-96x96.png',
				'/favicon.ico',
				'/favicon.svg',
				'/site.webmanifest',
				'/web-app-manifest-192x192.png',
				'/web-app-manifest-512x512.png'
			].sort()
		)
		expect(cachePaths.filter((path) => path.endsWith('.wasm')).sort()).toEqual(
			wasmRequests.map((request) => request.path).sort()
		)

		const readerPath = await page
			.getByRole('link', { name: 'Completely offline article', exact: true })
			.getAttribute('href')
		expect(readerPath).toMatch(/^\/articles\/[0-9a-f-]+$/)
		const organized = page
			.getByRole('region', { name: 'Saved articles' })
			.locator('[data-article-id]')
		await (
			await openArticleActions(organized)
		)
			.getByLabel('Status', { exact: true })
			.selectOption('archive')
		await expect(organized.getByLabel('Status', { exact: true })).toBeEnabled()
		await (
			await openArticleActions(organized)
		)
			.getByRole('button', { name: 'Favorite', exact: true })
			.click()
		await expect(
			(await openArticleActions(organized)).getByRole('button', {
				name: 'Remove favorite',
				exact: true
			})
		).toBeEnabled()

		await (
			await openArticleActions(organized)
		)
			.getByRole('button', { name: 'tags', exact: true })
			.click()
		const tagDialog = page.getByRole('dialog', { name: 'tags', exact: true })
		await tagDialog.locator('input[type="text"]').fill('RestartOnlyTag')
		await tagDialog.getByRole('button', { name: 'Add tag', exact: true }).click()
		await expect(
			tagDialog.getByRole('button', { name: 'Remove RestartOnlyTag', exact: true })
		).toBeVisible()
		await tagDialog.getByRole('button', { name: 'Close', exact: true }).click()
		await openLibrarySearch(page)
		await page
			.getByRole('searchbox', { name: 'Search articles', exact: true })
			.fill('offline shell')
		await expect(organized).toBeVisible()
		await page.evaluate(async () => {
			await new Promise<void>((resolve, reject) => {
				const request = indexedDB.deleteDatabase('delightful-clipper-search-v1')
				request.onsuccess = () => resolve()
				request.onerror = () => reject(new Error('Cache deletion failed'))
			})
		})
		await closeLibraryPopovers(page)
		await page.getByRole('link', { name: 'Completely offline article', exact: true }).click()
		await expect
			.poll(() =>
				page
					.locator('img[alt="Offline image fixture"]')
					.evaluateAll((images) =>
						images
							.filter((image): image is HTMLImageElement => image instanceof HTMLImageElement)
							.map((image) => image.naturalWidth)
					)
			)
			.toContain(16)
		const settings = await readingControls(page)
		await settings.getByRole('radio', { name: 'Dark', exact: true }).check()
		await settings.getByLabel('Font family', { exact: true }).selectOption('sans')
		await closeReadingControls(page)
		await page.getByRole('main').hover({ position: { x: 2, y: 100 } })
		await page.mouse.wheel(0, 3000)
		await expect
			.poll(async () =>
				Number((await page.getByText(/^\d+% read$/).innerText()).replace('% read', '').trim())
			)
			.toBeGreaterThan(5)
		const readingParagraph = await visibleReadingParagraph(page)
		expect(readingParagraph).toBeTruthy()
		// Leaving flushes the debounced position; live progress is not a persistence receipt.
		await readingControls(page)
		await page.getByRole('link', { name: 'Open library', exact: true }).click()
		await closeLibraryPopovers(page)
		await page.getByRole('link', { name: 'Completely offline article', exact: true }).click()
		await expect.poll(() => visibleReadingParagraph(page)).toBe(readingParagraph)
		await page.reload()
		await expect.poll(() => visibleReadingParagraph(page)).toBe(readingParagraph)
		await page.evaluate(() => {
			const worker = Reflect.get(globalThis, 'offlineApplicationWorker')
			if (!(worker instanceof Worker)) throw new Error('Missing application worker to terminate')
			worker.terminate()
		})
		await context.close()
		await ui.stop()
		context = await chromium.launchPersistentContext(profile, { headless: true })
		observe(context, 'source-reopened')
		await context.setOffline(true)
		const reopened = await context.newPage()
		await clearHttpCache(reopened)
		const offlineStarted = performance.now()
		const response = await reopened.goto('http://127.0.0.1:5190' + readerPath)
		expect(response?.fromServiceWorker()).toBe(true)
		await ready(reopened)
		await expect(reopened.getByText('offline', { exact: true })).toBeVisible()
		await expect(
			reopened.getByText('Offline startup prepared on this browser.', { exact: true })
		).toHaveCount(0)
		await expect(reopened.getByRole('article')).toContainText('Exact offline shell text café 🦊')
		await expect(reopened.locator('article code')).toHaveText('const offlineAnswer = 42;')
		await expect
			.poll(() =>
				reopened.evaluate(() =>
					[...(CSS.highlights.get('numeric') ?? [])].map((range) => range.toString())
				)
			)
			.toContain('42')
		await expect(reopened.locator('article code span')).toHaveCount(0)
		await expect
			.poll(() =>
				reopened
					.locator('img[alt="Offline image fixture"]')
					.evaluateAll((images) =>
						images
							.filter((image): image is HTMLImageElement => image instanceof HTMLImageElement)
							.map((image) => image.naturalWidth)
					)
			)
			.toContain(16)
		await expect.poll(() => visibleReadingParagraph(reopened)).toBe(readingParagraph)
		const savedSettings = await readingControls(reopened)
		await expect(savedSettings.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked()
		await expect(savedSettings.getByLabel('Font family', { exact: true })).toHaveValue('sans')
		await closeReadingControls(reopened)
		await expect(
			reopened.getByRole('article').getByRole('heading', { name: 'Offline structure' })
		).toBeVisible()
		await reopened.getByRole('article').locator('summary').click()
		await expect(reopened.getByRole('article').locator('svg')).toBeVisible()
		await expect(reopened.getByRole('article').locator('path')).toHaveAttribute('stroke', 'red')
		await reopened.getByRole('article').getByRole('link', { name: 'Citation', exact: true }).click()
		await reopened.getByRole('note').getByRole('link', { name: 'Open note', exact: true }).click()
		await expect(reopened.getByRole('article').locator('li')).toBeFocused()

		console.info(
			JSON.stringify({
				offlineColdReaderMs: Math.round(performance.now() - offlineStarted),
				webServerStopped: true,
				jazzServerStopped: true,
				httpCacheCleared: true
			})
		)

		await readingControls(reopened)
		await reopened.getByRole('link', { name: 'Open library', exact: true }).click()
		const offlineRow = reopened
			.getByRole('region', { name: 'Saved articles' })
			.locator('[data-article-id]')
		await expect(offlineRow).toHaveCount(1)
		await expect(offlineRow.getByLabel('Status', { exact: true })).toHaveValue('archive')
		await expect(offlineRow.getByRole('paragraph')).toContainText(
			'Exact offline shell text café 🦊'
		)
		await (
			await openArticleActions(offlineRow)
		)
			.getByRole('button', { name: 'tags', exact: true })
			.click()
		const offlineTags = reopened.getByRole('dialog', { name: 'tags', exact: true })
		await expect(
			offlineTags.getByRole('button', { name: 'Remove RestartOnlyTag', exact: true })
		).toBeVisible()
		await offlineTags.getByRole('button', { name: 'Close', exact: true }).click()
		await expect(
			(await openArticleActions(offlineRow)).getByRole('button', {
				name: 'Remove favorite',
				exact: true
			})
		).toHaveAttribute('aria-pressed', 'true')
		await openLibraryFilters(reopened)
		await reopened.getByRole('radio', { name: 'Inbox', exact: true }).check()
		await expect(reopened.getByText('No articles match this view.', { exact: true })).toBeVisible()
		await openLibraryFilters(reopened)
		await reopened.getByRole('radio', { name: 'Archive', exact: true }).check()
		await expect(offlineRow).toBeVisible()
		await openLibrarySearch(reopened)
		const search = reopened.getByRole('searchbox', { name: 'Search articles', exact: true })
		await openLibrarySearch(reopened)
		await search.fill('RESTARTONLYTAGS shel')
		await expect(offlineRow).toBeVisible()
		await openLibrarySearch(reopened)
		await search.fill('no-such-keyword')
		await expect(offlineRow).toHaveCount(0)
		await openLibrarySearch(reopened)
		await search.fill('RESTARTONLYTAGS shel')
		await expect(offlineRow).toBeVisible()
		await closeLibraryPopovers(reopened)
		await (
			await openArticleActions(offlineRow)
		)
			.getByRole('button', { name: 'Move to Trash', exact: true })
			.click()
		await expect(offlineRow).toHaveCount(0)
		await openLibraryFilters(reopened)
		await reopened.getByRole('radio', { name: 'Trash', exact: true }).check()
		await expect(offlineRow).toBeVisible()
		await expect(offlineRow.getByLabel('Status', { exact: true })).toHaveValue('archive')
		await closeLibraryPopovers(reopened)
		await (
			await openArticleActions(offlineRow)
		)
			.getByRole('button', { name: 'Restore article', exact: true })
			.click()
		await expect(offlineRow).toHaveCount(0)
		await openLibraryFilters(reopened)
		await reopened.getByRole('radio', { name: 'Archive', exact: true }).check()
		await expect(offlineRow).toBeVisible()
		await context.setOffline(false)
		await expect(reopened.getByText('online', { exact: true })).toBeVisible()
		await ui.start()
		await startAuthority()
		const sourceReload = await reopened.reload()
		expect(sourceReload?.status()).toBe(200)
		expect(sourceReload?.fromServiceWorker()).toBe(true)
		await restored.reload()

		const syncedOrganization = restored
			.getByRole('region', { name: 'Saved articles' })
			.locator('[data-article-id]')
		await expect(syncedOrganization.getByLabel('Status', { exact: true })).toHaveValue('archive', {
			timeout: 30000
		})
		await expect(
			(await openArticleActions(syncedOrganization)).getByRole('button', {
				name: 'Remove favorite',
				exact: true
			})
		).toHaveAttribute('aria-pressed', 'true')
		await restored
			.getByRole('region', { name: 'Saved articles' })
			.getByRole('link', { name: 'Completely offline article', exact: true })
			.click({ timeout: 30000 })
		await expect(restored.getByRole('article')).toContainText('Exact offline shell text café 🦊')
		const documentId = readerPath!.split('/').pop()!
		await expect
			.poll(async () => {
				const document = await authority.backend.db.one(
					app.libraryDocuments.where({ id: documentId }).include({ attachment: { site: true } })
				)
				return document
					? {
							...document,
							resumePosition: storedResumePositionSchema.parse(document.resumePosition)
						}
					: document
			})
			.toMatchObject({
				readingProgress: expect.any(Number),
				resumePosition: { interactedAt: expect.any(Date) },
				attachment: {
					excerpt: savedMetadata.excerpt,
					author: savedMetadata.author,
					publishedAt: savedMetadata.publishedTime,
					language: savedMetadata.lang,
					site: { name: savedMetadata.siteName }
				}
			})
		const savedDocument = await authority.backend.db.one(
			app.libraryDocuments.where({ id: documentId }).include({ attachment: true })
		)
		const attachmentId = savedDocument?.attachment?.id
		if (!attachmentId) throw new Error('Missing Article attachment')
		await expect
			.poll(() =>
				authority.backend.db.one(
					app.articleImages.where({
						articleId: attachmentId,
						sourceUrl: savedMetadata.featuredImageUrl
					})
				)
			)
			.toMatchObject({ status: 'ready' })
		const cover = await authority.backend.db.one(
			app.articleImages.where({
				articleId: attachmentId,
				sourceUrl: savedMetadata.featuredImageUrl
			})
		)
		expect(
			(await authority.backend.db.one(app.assets.where({ id: cover!.assetId! })))?.payload
				.byteLength
		).toBeGreaterThan(0)
		await restored.getByRole('article').locator('summary').click()
		await expect(restored.getByRole('article').locator('svg')).toBeVisible()
		await expect(restored.getByRole('article').locator('path')).toHaveAttribute('stroke', 'red')
		await expect(
			restored.getByRole('article').getByRole('heading', { name: 'Offline structure' })
		).toBeVisible()
	} finally {
		if (diagnostics.length)
			await info.attach('offline-reconnect-diagnostics', {
				body: JSON.stringify(diagnostics),
				contentType: 'application/json'
			})
		await independent.close()
		await context.close()
		await rm(profile, { recursive: true, force: true })
		await ui.start()
		await startAuthority()
	}
})

test('updates wait for all old tabs, reuse immutable bytes and delete only obsolete shell caches', async () => {
	const profile = await mkdtemp(join(tmpdir(), 'clipper-shell-update-'))
	const context = await chromium.launchPersistentContext(profile, { headless: true })
	try {
		const page = await context.newPage()
		await page.goto('http://127.0.0.1:5190')
		await ready(page)
		const second = await context.newPage()
		await second.goto('http://127.0.0.1:5190')
		await ready(second)
		await page.evaluate(async () => {
			await (await caches.open('unrelated-cache')).put('/unrelated', new Response('keep'))
		})
		const wasmBefore = ui.requests.filter((request) => request.path.endsWith('.wasm')).length
		ui.setRoot(buildB)
		const replacementStarted = context.waitForEvent('serviceworker')
		await page.evaluate(async () => {
			await (await navigator.serviceWorker.getRegistration())?.update()
		})
		await expect(
			page.getByText('An update is ready. Close all Clipper tabs and reopen to apply it safely.', {
				exact: true
			})
		).toBeVisible({ timeout: 45000 })
		const replacement = await replacementStarted
		const before = await page.evaluate(() => caches.keys())
		expect(before).toEqual(
			expect.arrayContaining([prefix + 'offline-a', prefix + 'offline-b', 'unrelated-cache'])
		)
		expect(ui.requests.filter((request) => request.path.endsWith('.wasm'))).toHaveLength(wasmBefore)
		await page.evaluate(async () => {
			;(await navigator.serviceWorker.getRegistration())?.waiting?.postMessage({
				type: 'ACTIVATE_UPDATE'
			})
		})
		await page.close()
		expect(
			await second.evaluate(
				async () => !!(await navigator.serviceWorker.getRegistration())?.waiting
			)
		).toBe(true)
		await second.close()
		// Reopening too early can give the old worker another controlled client.
		// Observe cleanup from the replacement worker while no Clipper tab is open.
		await expect
			.poll(() => replacement.evaluate(() => caches.keys()))
			.not.toContain(prefix + 'offline-a')
		const next = await context.newPage()
		await next.goto('http://127.0.0.1:5190')
		await ready(next)
		await expect.poll(() => next.evaluate(() => caches.keys())).not.toContain(prefix + 'offline-a')
		expect(await next.evaluate(() => caches.keys())).toEqual(
			expect.arrayContaining([prefix + 'offline-b', 'unrelated-cache'])
		)
	} finally {
		await context.close()
		await rm(profile, { recursive: true, force: true })
	}
})

test('failed update installation discards its partial cache and keeps the old build readable offline', async () => {
	const profile = await mkdtemp(join(tmpdir(), 'clipper-shell-failure-'))
	const context = await chromium.launchPersistentContext(profile, { headless: true })
	try {
		const page = await context.newPage()
		await page.goto('http://127.0.0.1:5190')
		await ready(page)
		ui.setRoot(buildB)
		ui.failRoot(true)
		await page.evaluate(async () => {
			const registration = await navigator.serviceWorker.getRegistration()
			if (!registration) throw new Error('Missing registration')
			await new Promise<void>((resolve, reject) => {
				registration.addEventListener(
					'updatefound',
					() => {
						const worker = registration.installing
						if (!worker) {
							reject(new Error('Missing installer'))
							return
						}
						worker.addEventListener('statechange', () => {
							if (worker.state === 'redundant') resolve()
						})
					},
					{ once: true }
				)
				void registration.update().catch(reject)
			})
		})
		expect(await page.evaluate(() => caches.keys())).toContain(prefix + 'offline-a')
		expect(await page.evaluate(() => caches.keys())).not.toContain(prefix + 'offline-b')
		await context.setOffline(true)
		await clearHttpCache(page)
		expect((await page.reload())?.fromServiceWorker()).toBe(true)
		await ready(page)
		await expect(page.getByRole('region', { name: 'Saved articles' })).toBeVisible()
	} finally {
		await context.close()
		await rm(profile, { recursive: true, force: true })
		ui.failRoot(false)
	}
})

test('production outputs contain exactly the native full and plain WASM binaries per build', async () => {
	for (const root of [buildA, buildB]) {
		const names = await readdir(root, { recursive: true })
		const binaries = names.filter((name) => name.endsWith('.wasm'))
		expect(binaries).toHaveLength(2)
		expect(binaries).toEqual(
			expect.arrayContaining([
				expect.stringMatching(/jazz_wasm_bg[.][^/]+[.]wasm$/),
				expect.stringMatching(/jazz_wasm_plain_bg[.][^/]+[.]wasm$/)
			])
		)
	}
})

test('first-install failure admits the DLF account path and retry prepares offline startup without replacing it', async () => {
	const profile = await mkdtemp(join(tmpdir(), 'clipper-offline-retry-'))
	const context = await chromium.launchPersistentContext(profile, { headless: true })
	try {
		ui.failWorker(true)
		const page = await context.newPage()
		await page.goto('http://127.0.0.1:5190')
		await expect(
			page.getByText('Offline startup could not be prepared. You can continue online and retry.', {
				exact: true
			})
		).toBeVisible({ timeout: 45000 })
		await expectLibrarySynced(page)
		expect((await page.evaluate(() => caches.keys())).some((name) => name.startsWith(prefix))).toBe(
			false
		)
		ui.failWorker(false)
		await page
			.locator('[data-offline-shell]')
			.getByRole('button', { name: 'Retry', exact: true })
			.click()
		await ready(page)
		await expectLibrarySynced(page)
		await expect(page.getByRole('button', { name: 'Create account', exact: true })).toHaveCount(0)
	} finally {
		ui.failWorker(false)
		await context.close()
		await rm(profile, { recursive: true, force: true })
	}
})

test('native annotations survive two complete offline browser restarts and reconcile to another profile', async ({
	browser
}) => {
	const profile = await mkdtemp(join(tmpdir(), 'clipper-annotation-offline-'))
	let context = await chromium.launchPersistentContext(profile, { headless: true })
	const independent = await browser.newContext()
	try {
		const page = await context.newPage()
		await fixtureArticle(page)
		await page.goto('http://127.0.0.1:5190')
		await ready(page)
		await expectLibrarySynced(page)
		const phrase = await readRecoveryPhrase(page)
		await openAddLink(page)
		await page.getByLabel('Article URL', { exact: true }).fill('https://example.com/offline')
		await page
			.getByRole('dialog', { name: 'Add link', exact: true })
			.getByRole('button', { name: 'Add link', exact: true })
			.click()
		await page.getByRole('link', { name: 'Completely offline article', exact: true }).click()
		const paragraph = page
			.getByRole('article')
			.getByRole('paragraph')
			.filter({ hasText: 'Exact offline shell text café' })
			.first()
		const quote = await paragraph.evaluate((node) => {
			const text = node.firstChild
			if (!(text instanceof Text)) throw new Error('Expected native text node')
			const range = document.createRange()
			range.selectNodeContents(text)
			const selection = window.getSelection()
			if (!selection) throw new Error('Selection unavailable')
			selection.removeAllRanges()
			selection.addRange(range)
			return range.toString()
		})
		await page.getByRole('button', { name: 'Add highlight', exact: true }).click()
		await expect(page.getByRole('blockquote')).toHaveText(quote)
		const group = page.getByRole('group', { name: 'highlight', exact: true })
		await group.getByRole('button', { name: 'Add note', exact: true }).click()
		await group.getByRole('textbox', { name: 'note', exact: true }).fill('Original native note.')
		await expect(page.getByText('note synced', { exact: true })).toBeVisible()
		await expect(page.getByRole('region', { name: 'highlights', exact: true })).toHaveAttribute(
			'aria-busy',
			'false'
		)
		const readerUrl = page.url()
		await clearHttpCache(page)
		await context.close()
		await ui.stop()
		await stopAuthority()

		context = await chromium.launchPersistentContext(profile, { headless: true })
		await context.setOffline(true)
		const offline = await context.newPage()
		await clearHttpCache(offline)
		const response = await offline.goto(readerUrl)
		expect(response?.fromServiceWorker()).toBe(true)
		await expect(offline.getByRole('blockquote')).toHaveText(quote)
		const offlineGroup = offline.getByRole('group', { name: 'highlight', exact: true })
		await expect(offlineGroup.getByRole('textbox', { name: 'note', exact: true })).toHaveValue(
			'Original native note.'
		)
		await offlineGroup
			.getByRole('textbox', { name: 'note', exact: true })
			.fill('An offline café 🦊 edit survives another process restart.')
		await expect(
			offline.getByRole('region', { name: 'highlights', exact: true }).getByRole('status')
		).toHaveText('Sync pending.')
		await expect(offline.getByRole('region', { name: 'highlights', exact: true })).toHaveAttribute(
			'aria-busy',
			'false'
		)
		await context.close()

		context = await chromium.launchPersistentContext(profile, { headless: true })
		await context.setOffline(true)
		const second = await context.newPage()
		await clearHttpCache(second)
		await second.goto(readerUrl)
		await expect(second.getByRole('blockquote')).toHaveText(quote)
		await expect(second.getByRole('textbox', { name: 'note', exact: true })).toHaveValue(
			'An offline café 🦊 edit survives another process restart.'
		)
		await startAuthority()
		await ui.start()
		await context.setOffline(false)
		await second.reload()
		const restored = await independent.newPage()
		await restored.goto('http://127.0.0.1:5190')
		await ready(restored)
		await restoreAccount(restored, phrase)
		await restored.getByRole('link', { name: 'Completely offline article', exact: true }).click()
		await expect(restored.getByRole('blockquote')).toHaveText(quote)
		await expect(restored.getByRole('textbox', { name: 'note', exact: true })).toHaveValue(
			'An offline café 🦊 edit survives another process restart.'
		)
	} finally {
		await context.close()
		await independent.close()
		await rm(profile, { recursive: true, force: true })
		await ui.start()
		await startAuthority()
	}
})

async function visibleBookParagraph(page: Page) {
	return page.getByRole('main').evaluate((main) => {
		const bounds = main.getBoundingClientRect()
		return Array.from(main.querySelectorAll('article p')).find((paragraph) => {
			const range = document.createRange()
			range.selectNodeContents(paragraph)
			return Array.from(range.getClientRects()).some(
				(rect) => rect.bottom > bounds.top && rect.top < bounds.bottom
			)
		})?.textContent
	})
}

test('EPUB positions, highlights and notes survive two cold offline browser restarts and reconcile to a restored profile', async ({
	browser
}) => {
	const response = await fetch(
		'https://raw.githubusercontent.com/futurepress/epub.js/eee359d0790002115a1156a9833c54f4bcd44c1d/test/fixtures/alice.epub'
	)
	if (!response.ok) throw new Error('Pinned EPUB fixture unavailable')
	const archive = Buffer.from(await response.arrayBuffer())
	expect(createHash('sha256').update(archive).digest('hex')).toBe(
		'deeca92b3705f7a23dad92f2d59d37369450a4336d7931aa5a28d5641f5f4f3c'
	)
	const profile = await mkdtemp(join(tmpdir(), 'clipper-epub-offline-'))
	let context = await chromium.launchPersistentContext(profile, { headless: true })
	const independent = await browser.newContext()
	try {
		const page = await context.newPage()
		await page.goto('http://127.0.0.1:5190')
		await ready(page)
		await expectLibrarySynced(page)
		const phrase = await readRecoveryPhrase(page)
		await page
			.getByLabel('Import book', { exact: true })
			.setInputFiles({ name: 'alice.epub', mimeType: 'application/epub+zip', buffer: archive })
		await expect(page).toHaveURL(/\/books\/[0-9a-f-]+$/u)
		const route = new URL(page.url()).pathname,
			id = route.split('/')[2]
		if (!id) throw new Error('Missing book route')
		await page.goto('http://127.0.0.1:5190' + route + '?chapter=OPS%2Fchapter_001.xhtml')
		await expect(page.getByRole('button', { name: 'Add note', exact: true })).toBeEnabled()
		await page.getByRole('button', { name: 'Add note', exact: true }).click()
		const region = page.getByRole('region', { name: 'highlights', exact: true })
		await region
			.getByRole('textbox', { name: 'note', exact: true })
			.fill('A private EPUB book note.')
		await expect(page.getByText('note synced', { exact: true })).toBeVisible()
		const paragraph = page
			.getByRole('article')
			.getByRole('paragraph')
			.filter({ hasText: 'Alice was beginning' })
			.first()
		await paragraph.scrollIntoViewIfNeeded()
		const quote = await paragraph.evaluate((node) => {
			const text = node.firstChild
			if (!text) throw new Error('Missing paragraph text')
			const range = document.createRange()
			range.setStart(text, 2)
			range.setEnd(text, 52)
			const selected = document.getSelection()
			if (!selected) throw new Error('Missing selection')
			selected.removeAllRanges()
			selected.addRange(range)
			return range.toString()
		})
		await page.getByRole('button', { name: 'Add highlight', exact: true }).click()
		const group = page.getByRole('group', { name: 'highlight', exact: true })
		await expect(group.getByRole('blockquote')).toHaveText(quote)
		await group.getByRole('button', { name: 'Add note', exact: true }).click()
		await group
			.getByRole('textbox', { name: 'note', exact: true })
			.fill('Original EPUB passage note.')
		await expect(page.getByText('note synced', { exact: true })).toBeVisible()
		await expect(region).toHaveAttribute('aria-busy', 'false')
		await page.goto('http://127.0.0.1:5190' + route + '?chapter=OPS%2Fchapter_001.xhtml')
		await expect(
			page.getByRole('heading', { name: 'Down The Rabbit-Hole', exact: true })
		).toBeVisible()
		const previous = (await authority.backend.db.one(app.libraryDocuments.where({ id })))
			?.epubResumePosition?.interactedAt
		await page.getByRole('main').hover({ position: { x: 2, y: 100 } })
		await page.mouse.wheel(0, 2400)
		await expect
			.poll(() => page.getByRole('main').evaluate((main) => main.scrollTop))
			.toBeGreaterThan(1500)
		await expect
			.poll(async () => {
				const position = (await authority.backend.db.one(app.libraryDocuments.where({ id })))
					?.epubResumePosition
				return (
					position?.interactedAt !== previous &&
					position?.version === 2 &&
					position.path === 'OPS/chapter_001.xhtml'
				)
			})
			.toBe(true)
		const visible = await visibleBookParagraph(page)
		expect(visible).toBeTruthy()
		await clearHttpCache(page)
		await context.close()
		await ui.stop()
		await stopAuthority()

		context = await chromium.launchPersistentContext(profile, { headless: true })
		await context.setOffline(true)
		const offline = await context.newPage()
		await clearHttpCache(offline)
		const reopened = await offline.goto('http://127.0.0.1:5190' + route)
		expect(reopened?.fromServiceWorker()).toBe(true)
		await expect.poll(() => visibleBookParagraph(offline)).toBe(visible)
		const offlineGroup = offline.getByRole('group', { name: 'highlight', exact: true })
		await expect(offlineGroup.getByRole('blockquote')).toHaveText(quote)
		await expect(offlineGroup.getByRole('textbox', { name: 'note', exact: true })).toHaveValue(
			'Original EPUB passage note.'
		)
		await expect
			.poll(() => offline.evaluate(() => CSS.highlights.get('clipper-annotations')?.size))
			.toBe(1)
		await offlineGroup
			.getByRole('textbox', { name: 'note', exact: true })
			.fill('An offline EPUB café 🦊 edit.')
		await expect(
			offline.getByRole('region', { name: 'highlights', exact: true }).getByRole('status')
		).toHaveText('Sync pending.')
		await expect(offline.getByRole('region', { name: 'highlights', exact: true })).toHaveAttribute(
			'aria-busy',
			'false'
		)
		await context.close()

		context = await chromium.launchPersistentContext(profile, { headless: true })
		await context.setOffline(true)
		const second = await context.newPage()
		await clearHttpCache(second)
		const again = await second.goto(
			'http://127.0.0.1:5190' + route + '?chapter=OPS%2Fchapter_001.xhtml'
		)
		expect(again?.fromServiceWorker()).toBe(true)
		await expect(
			second
				.getByRole('group', { name: 'highlight', exact: true })
				.getByRole('textbox', { name: 'note', exact: true })
		).toHaveValue('An offline EPUB café 🦊 edit.')
		await expect(
			second
				.getByRole('region', { name: 'highlights', exact: true })
				.getByRole('textbox', { name: 'note', exact: true })
				.first()
		).toHaveValue('A private EPUB book note.')
		await startAuthority()
		await ui.start()
		await context.setOffline(false)
		await second.reload()
		const restored = await independent.newPage()
		await restored.goto('http://127.0.0.1:5190')
		await ready(restored)
		await restoreAccount(restored, phrase)
		await restored
			.getByRole('link', { name: "Alice's Adventures in Wonderland", exact: true })
			.click()
		await expect(
			restored
				.getByRole('group', { name: 'highlight', exact: true })
				.getByRole('textbox', { name: 'note', exact: true })
		).toHaveValue('An offline EPUB café 🦊 edit.')
		await expect(
			restored
				.getByRole('region', { name: 'highlights', exact: true })
				.getByRole('textbox', { name: 'note', exact: true })
				.first()
		).toHaveValue('A private EPUB book note.')
		expect(
			(await authority.backend.db.all(app.notes.where({ documentId: id }))).map(
				(note) => note.source
			)
		).toEqual(['', ''])
	} finally {
		await context.close()
		await independent.close()
		await rm(profile, { recursive: true, force: true })
		await ui.start()
		await startAuthority()
	}
})
