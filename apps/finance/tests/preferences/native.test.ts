import { createServer } from 'node:http'
import { glob, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromium, firefox, webkit, type Browser, type Page } from '@playwright/test'
import { build } from 'vite'
import type {} from './browser.js'

let directory = '',
	origin = ''
let server: ReturnType<typeof createServer> | undefined

beforeAll(async () => {
	directory = await mkdtemp(join(tmpdir(), 'finance-preferences-'))
	const output = join(directory, 'build')
	await build({
		configFile: false,
		tsconfig: resolve('tests/preferences/tsconfig.json'),
		logLevel: 'silent',
		build: {
			outDir: output,
			lib: {
				entry: resolve('tests/preferences/browser.ts'),
				formats: ['es'],
				fileName: () => 'browser.js'
			}
		}
	})
	const assets = new Map<string, Buffer>()
	for await (const file of glob('**/*.js', { cwd: output }))
		assets.set('/' + file, await readFile(join(output, file)))
	const listener = createServer((request, response) => {
		const asset = assets.get(request.url ?? '/')
		response.writeHead(asset || request.url === '/' ? 200 : 404, {
			'Content-Type': asset ? 'application/javascript' : 'text/html'
		})
		response.end(
			asset ??
				'<!doctype html><title>Disposable storage fixture</title><script type="module" src="/browser.js"></script>'
		)
	})
	server = listener
	await new Promise<void>((resolve, reject) => {
		listener.once('error', reject)
		listener.listen(0, '127.0.0.1', resolve)
	})
	const address = listener.address()
	if (!address || typeof address === 'string') throw new Error('Missing fixture address')
	origin = `http://127.0.0.1:${address.port}`
})

afterAll(async () => {
	await new Promise<void>((resolve, reject) => {
		if (!server?.listening) return resolve()
		server.close((error) => (error ? reject(error) : resolve()))
		server.closeAllConnections()
	})
	if (directory) await rm(directory, { recursive: true, force: true })
})

async function openFixture(page: Page) {
	await page.goto(origin)
	await page.waitForFunction(() => window.financePreferences !== undefined)
}

describe.each([
	{ name: 'Chromium', type: chromium },
	{ name: 'Firefox', type: firefox },
	{ name: 'WebKit', type: webkit }
])('$name native Finance preferences', ({ type }) => {
	let browser: Browser | undefined
	beforeAll(async () => {
		browser = await type.launch({ headless: true })
	})
	afterAll(async () => {
		await browser?.close()
	})
	async function withPage<Result>(run: (page: Page) => Promise<Result>) {
		if (!browser) throw new Error('Missing native browser')
		const context = await browser.newContext()
		try {
			const page = await context.newPage()
			await openFixture(page)
			return await run(page)
		} finally {
			await context.close()
		}
	}

	it('reads old order records and preserves their physical key and value on write', async () => {
		const result = await withPage((page) =>
			page.evaluate(async () => {
				const f = window.financePreferences
				const key = JSON.stringify(['identity', 'workspace'])
				const physicalKey = JSON.stringify(['legacy', key])
				const a = '30000000-0000-4000-8000-000000000001'
				const b = '30000000-0000-4000-8000-000000000002'
				await f.rawRecord(physicalKey, { value: [b, a] })
				const store = f.createFinanceAccountOrderStorage('legacy')
				const before = await store.read(key)
				await store.write(key, [a, b])
				const raw = await f.rawRecord(physicalKey)
				await f.rawRecord(physicalKey, { value: ['invalid'] })
				const invalid = await store.read(key)
				const missing = await store.read('missing')
				await f.deleteStorage()
				return { before, raw, invalid, missing }
			})
		)
		expect(result).toEqual({
			before: ['30000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000001'],
			raw: ['30000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002'],
			invalid: [],
			missing: []
		})
	})

	it('keeps independent records, namespaces, identities and workspaces separate', async () => {
		const result = await withPage((page) =>
			page.evaluate(async () => {
				const f = window.financePreferences
				const identity = '10000000-0000-4000-8000-000000000001'
				const other = '10000000-0000-4000-8000-000000000002'
				const a = '20000000-0000-4000-8000-000000000001'
				const b = '20000000-0000-4000-8000-000000000002'
				const storage = f.createFinancePreferencesStorage('one')
				await Promise.all([
					storage.bind(f.lastWorkspacePreference(identity)).write(b),
					storage.bind(f.accountFilterPreference(identity, a)).write([]),
					storage.bind(f.accountFilterPreference(identity, b)).write(null)
				])
				const last = await storage.bind(f.lastWorkspacePreference(identity)).read()
				const none = await storage.bind(f.accountFilterPreference(identity, a)).read()
				const all = await storage.bind(f.accountFilterPreference(identity, b)).read()
				const otherIdentity = await storage.bind(f.accountFilterPreference(other, a)).read()
				const otherNamespace = await f
					.createFinancePreferencesStorage('two')
					.bind(f.lastWorkspacePreference(identity))
					.read()
				await f.deleteStorage()
				return { last, none, all, otherIdentity, otherNamespace }
			})
		)
		expect(result).toEqual({
			last: { status: 'found', value: '20000000-0000-4000-8000-000000000002' },
			none: { status: 'found', value: [] },
			all: { status: 'found', value: null },
			otherIdentity: { status: 'missing' },
			otherNamespace: { status: 'missing' }
		})
	})

	it('rejects an aborted write even after the put request succeeded', async () => {
		const result = await withPage((page) =>
			page.evaluate(async () => {
				const f = window.financePreferences
				const record = f.lastWorkspacePreference('10000000-0000-4000-8000-000000000001')
				const storage = f.createFinancePreferencesStorage('abort').bind(record)
				const a = '20000000-0000-4000-8000-000000000001'
				await storage.write(a)
				let requestSucceeded = false,
					rejected = false
				const original = IDBObjectStore.prototype.put
				IDBObjectStore.prototype.put = function (value, key) {
					const request = original.call(this, value, key)
					IDBObjectStore.prototype.put = original
					request.addEventListener('success', () => {
						requestSucceeded = true
						this.transaction.abort()
					})
					return request
				}
				try {
					await storage.write('20000000-0000-4000-8000-000000000002')
				} catch {
					rejected = true
				} finally {
					IDBObjectStore.prototype.put = original
				}
				const retained = await storage.read()
				await f.deleteStorage()
				return { requestSucceeded, rejected, retained }
			})
		)
		expect(result).toEqual({
			requestSucceeded: true,
			rejected: true,
			retained: { status: 'found', value: '20000000-0000-4000-8000-000000000001' }
		})
	})

	it('refuses a blocked upgrade and aborts it after the blocker closes', async () => {
		const result = await withPage((page) =>
			page.evaluate(async () => {
				const f = window.financePreferences
				const record = f.lastWorkspacePreference('10000000-0000-4000-8000-000000000001')
				let rejected = false
				const factory: IDBFactory = {
					cmp: indexedDB.cmp.bind(indexedDB),
					databases: indexedDB.databases.bind(indexedDB),
					deleteDatabase: indexedDB.deleteDatabase.bind(indexedDB),
					open: (name) => indexedDB.open(name, 2)
				}
				const connection = await new Promise<IDBDatabase>((resolve, reject) => {
					const r = indexedDB.open('delightful-finance-preferences', 1)
					r.onupgradeneeded = () => r.result.createObjectStore('account-order')
					r.onsuccess = () => resolve(r.result)
					r.onerror = () => reject(r.error)
				})
				try {
					await f.createFinancePreferencesStorage('blocked', factory).bind(record).read()
				} catch {
					rejected = true
				}
				connection.close()
				// The upgrade request is ahead of deletion in IndexedDB's native queue.
				await f.deleteStorage()
				return rejected
			})
		)
		expect(result).toBe(true)
	})

	it('closes a late successful open after its blocked signal was refused', async () => {
		const result = await withPage((page) =>
			page.evaluate(async () => {
				const f = window.financePreferences
				const record = f.lastWorkspacePreference('10000000-0000-4000-8000-000000000001')
				await f.rawRecord('unrelated', { value: 'seed' })
				let rejected = false,
					nativeOpened = false
				// Inject the refusal signal while retaining the real native open receipt.
				const factory: IDBFactory = {
					cmp: indexedDB.cmp.bind(indexedDB),
					databases: indexedDB.databases.bind(indexedDB),
					deleteDatabase: indexedDB.deleteDatabase.bind(indexedDB),
					open: (name, version) => {
						const request = indexedDB.open(name, version)
						queueMicrotask(() => request.dispatchEvent(new Event('blocked')))
						request.addEventListener('success', () => {
							nativeOpened = true
						})
						return request
					}
				}
				try {
					await f.createFinancePreferencesStorage('late', factory).bind(record).read()
				} catch {
					rejected = true
				}
				await f.deleteStorage()
				return { rejected, nativeOpened }
			})
		)
		expect(result).toEqual({ rejected: true, nativeOpened: true })
	})

	it('reports invalid records without rewriting them and releases failed reads', async () => {
		const result = await withPage((page) =>
			page.evaluate(async () => {
				const f = window.financePreferences
				const identity = '10000000-0000-4000-8000-000000000001'
				const record = f.lastWorkspacePreference(identity)
				const key = JSON.stringify(['invalid', 'last-workspace', identity])
				const future = { version: 99, value: 'future data' }
				await f.rawRecord(key, { value: future })
				const storage = f.createFinancePreferencesStorage('invalid')
				const invalid = await storage.bind(record).read()
				const raw = await f.rawRecord(key)
				let rejected = false
				try {
					await storage
						.bind({
							...record,
							decode: () => {
								throw new Error('Decoder failed')
							}
						})
						.read()
				} catch {
					rejected = true
				}
				await f.deleteStorage()
				return { invalid, raw, rejected }
			})
		)
		expect(result).toEqual({
			invalid: { status: 'invalid' },
			raw: { version: 99, value: 'future data' },
			rejected: true
		})
	})

	it('rejects native open errors without leaking connections', async () => {
		const result = await withPage((page) =>
			page.evaluate(async () => {
				const f = window.financePreferences
				await new Promise<void>((resolve, reject) => {
					const request = indexedDB.open('delightful-finance-preferences', 2)
					request.onsuccess = () => {
						request.result.close()
						resolve()
					}
					request.onerror = () => reject(request.error)
				})
				let rejected = false
				try {
					await f
						.createFinancePreferencesStorage('version')
						.bind(f.lastWorkspacePreference('10000000-0000-4000-8000-000000000001'))
						.read()
				} catch {
					rejected = true
				}
				await f.deleteStorage()
				return rejected
			})
		)
		expect(result).toBe(true)
	})

	it('reopens committed worker writes after complete browser-process restarts', async () => {
		const profile = await mkdtemp(join(directory, 'profile-'))
		const identityId = '10000000-0000-4000-8000-000000000001'
		const workspaceId = '20000000-0000-4000-8000-000000000001'
		const selected = ['30000000-0000-4000-8000-000000000001']
		try {
			const first = await type.launchPersistentContext(profile, { headless: true })
			try {
				const page = await first.newPage()
				await openFixture(page)
				expect(
					await page.evaluate(
						async (input) => {
							const f = window.financePreferences
							const worker = f.createStorageWorker()
							try {
								return await new Promise<unknown>((resolve, reject) => {
									worker.onmessage = (event) => resolve(event.data)
									worker.onerror = () => reject(new Error('Storage worker failed'))
									worker.postMessage(input)
								})
							} finally {
								worker.terminate()
							}
						},
						{ namespace: 'restart', identityId, workspaceId, selected }
					)
				).toEqual({ ok: true })
			} finally {
				await first.close()
			}
			const second = await type.launchPersistentContext(profile, { headless: true })
			try {
				const page = await second.newPage()
				await openFixture(page)
				await second.setOffline(true)
				expect(
					await page.evaluate(
						async ({ identityId, workspaceId }) => {
							const f = window.financePreferences
							const record = f.accountFilterPreference(identityId, workspaceId)
							const storage = f.createFinancePreferencesStorage('restart').bind(record)
							const loaded = await storage.read()
							await storage.write([])
							return loaded
						},
						{ identityId, workspaceId }
					)
				).toEqual({ status: 'found', value: selected })
			} finally {
				await second.close()
			}
			const third = await type.launchPersistentContext(profile, { headless: true })
			try {
				const page = await third.newPage()
				await openFixture(page)
				expect(
					await page.evaluate(
						async ({ identityId, workspaceId }) => {
							const f = window.financePreferences
							return f
								.createFinancePreferencesStorage('restart')
								.bind(f.accountFilterPreference(identityId, workspaceId))
								.read()
						},
						{ identityId, workspaceId }
					)
				).toEqual({ status: 'found', value: [] })
			} finally {
				await third.close()
			}
		} finally {
			await rm(profile, { recursive: true, force: true })
		}
	})
})
