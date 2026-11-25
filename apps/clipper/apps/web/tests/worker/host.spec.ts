import { test, closeSeedReplica } from '../seed-fixture.js'
import { z } from 'zod'
import { expect } from '@playwright/test'

test('a forcibly stopped host reports failure without clean closure or releasing native custody', async ({
	page
}) => {
	await closeSeedReplica(page)
	await page.goto('/')
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
	const result = await page.evaluate(async () => {
		const path = '/tests/worker/host-stop-driver.ts'
		return (await import(/* @vite-ignore */ path)).qualifyForcedHostStop()
	})
	expect(result).toEqual({
		outcome: 'failed-after-stop',
		failures: 1,
		releases: 0,
		closure: []
	})
})

test('dedicated worker reuses the existing identity and persistent library without a Window shim', async ({
	page
}) => {
	await closeSeedReplica(page)
	await page.goto('/')
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
	const result = await page.evaluate(async () => {
		const path = '/tests/worker/host-driver.ts'
		return (await import(/* @vite-ignore */ path)).qualifyHost()
	})
	expect(result).toMatchObject({
		type: 'READY',
		sameAccount: true,
		closed: true,
		existing: true,
		written: true,
		domainSaved: true,
		windowPresent: false,
		sharedWorker: 'undefined'
	})
	await closeSeedReplica(page)
	await page.reload()
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
	await expect(page.getByRole('link', { name: 'Worker proof', exact: true })).toBeVisible()
	const { operationId } = z.object({ operationId: z.string().uuid() }).parse(result)
	await page.evaluate(async () => {
		const path = '/tests/worker/host-driver.ts'
		const driver = await import(/* @vite-ignore */ path)
		await driver.workerIntentExists('00000000-0000-4000-8000-000000000000')
	})
	await page.context().setOffline(true)
	const retained = await page.evaluate(async (id) => {
		const path = '/tests/worker/host-driver.ts'
		return (await import(/* @vite-ignore */ path)).workerIntentExists(id)
	}, operationId)
	expect(retained).toBe(true)
	await page.context().setOffline(false)
})

test('application worker runs DLF readiness and domain library, then drains before closing', async ({
	page
}) => {
	await closeSeedReplica(page)
	await page.goto('/')
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
	const result = await page.evaluate(async () => {
		const path = '/tests/worker/host-driver.ts'
		return (await import(/* @vite-ignore */ path)).qualifyApplicationHost()
	})
	expect(result).toMatchObject({
		type: 'VIEW',
		library: { rows: [], total: 0 },
		worker: { windowPresent: false }
	})
})

test('application worker waits for acquisition during immediate shutdown', async ({ page }) => {
	await closeSeedReplica(page)
	await page.goto('/')
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
	const result = await page.evaluate(async () => {
		const path = '/tests/worker/host-driver.ts'
		return (await import(/* @vite-ignore */ path)).qualifyApplicationHost(true)
	})
	expect(result).toEqual({ closed: true })
	await closeSeedReplica(page)
	await page.reload()
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
})

test('application shutdown retains an attached reader surface until its viewport closes', async ({
	page
}) => {
	let viewportAttached = false
	page.on('console', (message) => {
		const text = message.text()
		if (
			text.includes('"machine":"reader-experience"') &&
			text.includes('"active.viewport.owning.active"')
		)
			viewportAttached = true
	})
	await closeSeedReplica(page)
	await page.goto('/')
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
	await page.evaluate(async () => {
		const path = '/tests/worker/host-driver.ts'
		await (await import(/* @vite-ignore */ path)).qualifyHost()
	})
	await closeSeedReplica(page)
	await page.reload()
	await page.getByRole('link', { name: 'Worker proof', exact: true }).click()
	await expect(page.getByRole('article')).toContainText('Saved in a worker.')
	await expect.poll(() => viewportAttached).toBe(true)
	const worker = page.workers().find((value) => value.url().includes('application.worker'))
	if (!worker) throw new Error('Application worker unavailable')
	const closed = worker.waitForEvent('close', { timeout: 15000 })
	await worker.evaluate(() => {
		self.dispatchEvent(new MessageEvent('message', { data: { type: 'SHUTDOWN' } }))
	})
	await closed
})

test('worker provisions the first local account and library without a Window application instance', async ({
	page
}) => {
	await page.route('**/worker-fixture', (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: '<!doctype html><html><body><div id="worker-test"></div></body></html>'
		})
	)
	await closeSeedReplica(page)
	await page.goto('/worker-fixture')
	await expect(page.locator('#worker-test')).toBeAttached()
	expect(
		await page.evaluate(
			(prefix) => Object.keys(localStorage).filter((key) => key.startsWith(prefix)),
			'jazz-account-selection-'
		)
	).toEqual([])
	const result = await page.evaluate(async () => {
		const path = '/tests/worker/host-driver.ts'
		return (await import(/* @vite-ignore */ path)).qualifyApplicationHost()
	})
	expect(result).toMatchObject({
		type: 'VIEW',
		library: { rows: [], total: 0 },
		worker: { windowPresent: false }
	})
	await closeSeedReplica(page)
	await page.goto('/')
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
})

test('web UI opens one application worker without loading Jazz WASM on the UI thread', async ({
	page
}) => {
	await page.addInitScript(() => {
		Object.assign(globalThis, { mainThreadWasmCalls: 0 })
		for (const name of ['compile', 'compileStreaming', 'instantiate', 'instantiateStreaming']) {
			const native = Reflect.get(WebAssembly, name)
			if (typeof native !== 'function') continue
			Reflect.set(WebAssembly, name, (...args: unknown[]) => {
				Reflect.set(
					globalThis,
					'mainThreadWasmCalls',
					Number(Reflect.get(globalThis, 'mainThreadWasmCalls')) + 1
				)
				return Reflect.apply(native, WebAssembly, args)
			})
		}
	})
	await closeSeedReplica(page)
	await page.goto('/')
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
	expect(
		page.workers().filter((worker) => worker.url().includes('application.worker'))
	).toHaveLength(1)
	const wasm = await page.evaluate(() => Reflect.get(globalThis, 'mainThreadWasmCalls'))
	expect(wasm).toBe(0)
})

test('worker refuses stale library intent before issuing a save', async ({ page }) => {
	await closeSeedReplica(page)
	await page.goto('/')
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
	const result = await page.evaluate(async () => {
		const path = '/tests/worker/host-driver.ts'
		return (await import(/* @vite-ignore */ path)).qualifyScopedCommands()
	})
	expect(result).toEqual({ valid: true, stale: false })
})

test('the Window fixture drains the IndexedDB store and refuses later writes without replacing selection', async ({
	page
}) => {
	await page.goto('/')
	await expect(page.getByRole('region', { name: 'Saved articles', exact: true })).toBeVisible()
	const result = await page.evaluate(async () => {
		const path = '/tests/browser-account-store.ts'
		const { browserAccountStore, fixtureServerUrl } = await import(/* @vite-ignore */ path)
		const original = browserAccountStore(fixtureServerUrl())
		const before = await original.store.read()
		await original.store.update((value: string | null) => value ?? '')
		await original.close()
		let issued = false,
			refused = false
		try {
			await original.store.update(() => {
				issued = true
				return ''
			})
		} catch (error) {
			refused =
				typeof error === 'object' &&
				error !== null &&
				'writeOutcome' in error &&
				error.writeOutcome === 'not-issued'
		}
		const reopened = browserAccountStore(fixtureServerUrl())
		try {
			return {
				retained: before !== null && (await reopened.store.read()) === before,
				issued,
				refused
			}
		} finally {
			await reopened.close()
		}
	})
	expect(result).toEqual({ retained: true, issued: false, refused: true })
})

test('uses a fresh IndexedDB selection without reading or changing either legacy selection format', async ({
	page
}) => {
	await page.route('**/worker-fixture', (route) =>
		route.fulfill({
			contentType: 'text/html',
			body: '<!doctype html><html><body>Worker fixture</body></html>'
		})
	)
	await page.goto('/worker-fixture')
	await page.evaluate(async () => {
		const path = '/tests/worker/legacy-selection-driver.ts'
		await (await import(/* @vite-ignore */ path)).seedLegacySelection()
	})
	const result = await page.evaluate(async () => {
		const hostPath = '/tests/worker/host-driver.ts'
		await (await import(/* @vite-ignore */ hostPath)).qualifyApplicationHost()
		const legacyPath = '/tests/worker/legacy-selection-driver.ts'
		return (await import(/* @vite-ignore */ legacyPath)).inspectCutover()
	})
	expect(result).toEqual({ freshIdentity: true, legacyReads: 0, legacyUntouched: true })
})
