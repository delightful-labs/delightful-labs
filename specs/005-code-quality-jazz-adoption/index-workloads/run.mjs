// A native SQLite/query benchmark, not an application runtime or a browser latency budget.
import { bindings } from './bindings.mjs'
import { seed, workloads, check, id } from './fixtures.mjs'
import { writeFile, readdir, stat, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
const output = resolve(process.argv[2] ?? '/private/tmp/delightful-index-workloads.json')
const sizes = process.env.INDEX_SIZES
	? process.env.INDEX_SIZES.split(',').map(Number)
	: [1000, 10000]
const passes = Number(process.env.INDEX_PASSES ?? 2),
	samples = Number(process.env.INDEX_SAMPLES ?? 30)
assert.ok(sizes.every((size) => Number.isSafeInteger(size) && size >= 100 && size <= 100000))
assert.ok(Number.isInteger(passes) && passes >= 1 && passes <= 4)
assert.ok(Number.isInteger(samples) && samples >= 2 && samples <= 100)
const results = []
async function diskBytes(path) {
	let bytes = 0
	for (const entry of await readdir(path, { withFileTypes: true })) {
		const next = join(path, entry.name)
		bytes += entry.isDirectory() ? await diskBytes(next) : (await stat(next)).size
	}
	return bytes
}
function percentiles(times) {
	const sorted = [...times].sort((a, b) => a - b)
	return {
		p50Ms: sorted[Math.floor(sorted.length / 2)],
		p95Ms: sorted[Math.floor(sorted.length * 0.95)],
		maxMs: sorted.at(-1)
	}
}
async function current(jazz, user) {
	return jazz.forReqUser(
		new Request('http://benchmark.invalid/api/jazz', {
			headers: { 'x-synthetic-user': 'index-fixture-user-' + user }
		})
	)
}
async function waitUntil(predicate) {
	const until = performance.now() + 10000
	while (!predicate()) {
		if (performance.now() > until)
			throw new Error('Native subscription did not reach expected result')
		await delay(5)
	}
}
async function live(project, jazz, app, data, db) {
	const scope = data.scopes[0]
	const query =
		project === 'finance'
			? app.simplefinSyncAttempts
					.where({ organizationId: scope, connectionId: id(5, 0) })
					.orderBy('startedAt', 'desc')
					.orderBy('id', 'desc')
					.limit(21)
			: app.tags.where({ libraryId: scope }).include({ memberships: true })
	let rows = [],
		notifications = 0,
		failure
	const release = db.subscribe(
		query,
		{
			onUpdate: (value) => {
				rows = value
				notifications++
			},
			onError: (error) => {
				failure = error
			}
		},
		{ tier: 'local-first' }
	)
	try {
		await waitUntil(() => notifications > 0 || failure)
		if (failure) throw failure
		const before = rows.map((row) => row.id),
			newId = id(99, 0),
			started = performance.now()
		if (project === 'finance') {
			await jazz.db
				.insert(
					app.simplefinSyncAttempts,
					{
						organizationId: scope,
						connectionId: id(5, 0),
						initiatedBy: data.users[0],
						startedAt: new Date('2026-11-25'),
						finishedAt: null,
						outcome: 'unfinished',
						importSettlement: 'notStarted'
					},
					{ id: newId }
				)
				.wait({ tier: 'global' })
			await waitUntil(() => rows[0]?.id === newId || failure)
			assert.deepEqual(
				rows.map((row) => row.id),
				[newId, ...before.slice(0, 20)]
			)
			await jazz.db
				.update(app.simplefinSyncAttempts, newId, { startedAt: new Date('2020-01-01') })
				.wait({ tier: 'global' })
			await waitUntil(() => rows[0]?.id === before[0] || failure)
			assert.deepEqual(
				rows.map((row) => row.id),
				before
			)
			await jazz.db.delete(app.simplefinSyncAttempts, newId).wait({ tier: 'global' })
			const deleted = before[0]
			assert.ok(deleted)
			await jazz.db.delete(app.simplefinSyncAttempts, deleted).wait({ tier: 'global' })
			data.attempts = data.attempts.filter((row) => row.id !== deleted)
			const expected = workloads(project, app, data).find(
				(item) => item.name === 'history-21'
			).expected
			await waitUntil(() => rows[0]?.id === expected[0] || failure)
			assert.deepEqual(
				rows.map((row) => row.id),
				expected,
				'delete pulls next page boundary row'
			)
		} else {
			await jazz.db
				.insert(app.tags, { libraryId: scope, key: 'cf-1.1.2:live', name: 'Live' }, { id: newId })
				.wait({ tier: 'global' })
			await waitUntil(() => rows.some((row) => row.id === newId) || failure)
			await jazz.db
				.insert(
					app.documentTags,
					{ libraryId: scope, documentId: id(6, 0), tagId: newId, assigned: true },
					{ id: id(99, 1) }
				)
				.wait({ tier: 'global' })
			await waitUntil(
				() => rows.find((row) => row.id === newId)?.memberships.length === 1 || failure
			)
			await jazz.db
				.update(app.documentTags, id(99, 1), { assigned: false })
				.wait({ tier: 'global' })
			await waitUntil(
				() => rows.find((row) => row.id === newId)?.memberships[0]?.assigned === false || failure
			)
			// Backend-only fixture cleanup; product policies intentionally forbid deleting tags.
			await jazz.db.delete(app.documentTags, id(99, 1)).wait({ tier: 'global' })
			await jazz.db.delete(app.tags, newId).wait({ tier: 'global' })
			await waitUntil(
				() => (rows.length === before.length && !rows.some((row) => row.id === newId)) || failure
			)
			assert.deepEqual(rows.map((row) => row.id).sort(), [...before].sort())
		}
		if (failure) throw failure
		return { notifications, elapsedMs: performance.now() - started }
	} finally {
		release()
	}
}
for (let pass = 0; pass < passes; pass++)
	for (const size of sizes)
		for (const project of ['finance', 'clipper'])
			for (const variant of pass % 2 ? ['composite', 'default'] : ['default', 'composite']) {
				console.info(JSON.stringify({ starting: { pass, size, project, variant } }))
				const f = await bindings(project, variant),
					path = join(f.scratch, 'store')
				const options = {
					app: f.app,
					permissions: f.permissions,
					store: f.sqlite({ path }),
					authenticate: (request) => ({
						userId: request.headers.get('x-synthetic-user') ?? 'index-fixture-user-5',
						expiresAt: Math.floor(Date.now() / 1000) + 3600
					})
				}
				let jazz = f.createJazz(options)
				try {
					const started = performance.now()
					await jazz.ready()
					const startupMs = performance.now() - started
					const seedStarted = performance.now(),
						data = await seed(project, jazz, f.app, size),
						seedMs = performance.now() - seedStarted
					const db = await current(jazz, 0),
						foreign = await current(jazz, 1),
						stranger = await current(jazz, 5)
					const cases = workloads(project, f.app, data),
						measurements = []
					for (const workload of cases) {
						const start = performance.now(),
							first = await db.all(workload.query, { tier: 'remote' }),
							firstMs = performance.now() - start
						check(workload, first)
						assert.deepEqual(
							await foreign.all(workload.query, { tier: 'remote' }),
							[],
							workload.name + ' foreign'
						)
						assert.deepEqual(
							await stranger.all(workload.query, { tier: 'remote' }),
							[],
							workload.name + ' stranger'
						)
						const timings = {}
						for (const tier of ['local-first', 'remote']) {
							const times = []
							for (let n = 0; n < samples; n++) {
								const begin = performance.now(),
									rows = await db.all(workload.query, { tier })
								times.push(performance.now() - begin)
								check(workload, rows)
							}
							timings[tier] = percentiles(times)
						}
						measurements.push({
							name: workload.name,
							rows: first.length,
							firstRemoteMs: firstMs,
							...timings
						})
					}
					if (project === 'finance') {
						const viewer = await current(jazz, 4),
							visible = await viewer.all(
								f.app.transactions.where({ organizationId: data.scopes[0] }),
								{ tier: 'remote' }
							)
						assert.equal(
							visible.length,
							data.transactions.filter(
								(row) => row.organizationId === data.scopes[0] && row.accountId === id(3, 0)
							).length
						)
						assert.ok(visible.every((row) => row.accountId === id(3, 0)))
						assert.deepEqual(await viewer.all(cases[1].query, { tier: 'remote' }), [])
					}
					const liveResult = await live(project, jazz, f.app, data, db)
					const writes = {}
					const writeKinds =
						project === 'finance' ? ['transactions', 'attempts'] : ['notes', 'highlights', 'tags']
					for (const kind of writeKinds) {
						const localTimes = [],
							globalTimes = []
						for (let batch = 0; batch < 5; batch++) {
							const start = performance.now(),
								tx = jazz.db.beginTransaction(),
								updates = []
							for (let n = 0; n < 20; n++) {
								const row = data[kind][n]
								assert.ok(row)
								if (kind === 'transactions') {
									const patch = { bookedOn: `2026-02-${String(1 + batch).padStart(2, '0')}` }
									tx.update(f.app.transactions, row.id, patch)
									updates.push(() => Object.assign(row, patch))
								} else if (kind === 'attempts') {
									const patch = {
										finishedAt: new Date(1768000000000 + batch * 1000),
										outcome: 'succeeded',
										importSettlement: 'confirmed'
									}
									tx.update(f.app.simplefinSyncAttempts, row.id, patch)
									updates.push(() => Object.assign(row, patch))
								} else if (kind === 'notes') {
									const patch = { text: 'Updated note ' + batch }
									tx.update(f.app.notes, row.id, patch)
									updates.push(() => Object.assign(row, patch))
								} else if (kind === 'highlights') {
									const value = {
										libraryId: data.scopes[0],
										documentId: id(6, 0),
										source: 'https://example.invalid/new-highlight'
									}
									const rowId = id(91, batch * 20 + n)
									tx.insert(f.app.highlights, value, { id: rowId })
									updates.push(() => data.highlights.push({ id: rowId, ...value }))
								} else {
									const number = batch * 20 + n,
										tagId = id(90, number),
										membershipId = id(92, number)
									const value = {
										libraryId: data.scopes[0],
										key: 'cf-1.1.2:new' + number,
										name: 'New' + number
									}
									const membership = {
										libraryId: data.scopes[0],
										documentId: id(6, 0),
										tagId,
										assigned: true
									}
									tx.insert(f.app.tags, value, { id: tagId })
									tx.insert(f.app.documentTags, membership, { id: membershipId })
									updates.push(() => {
										data.tags.push({ id: tagId, ...value })
										data.memberships.push({ id: membershipId, ...membership })
									})
								}
							}
							const receipt = tx.commit()
							await receipt.wait({ tier: 'local' })
							localTimes.push(performance.now() - start)
							await receipt.wait({ tier: 'global' })
							globalTimes.push(performance.now() - start)
							for (const update of updates) update()
						}
						writes[kind] = { local: percentiles(localTimes), global: percentiles(globalTimes) }
					}
					await jazz.close()
					const storeBytes = await diskBytes(path),
						reopenStarted = performance.now()
					jazz = f.createJazz(options)
					await jazz.ready()
					const reopenMs = performance.now() - reopenStarted,
						reopened = await current(jazz, 0),
						reopenQueries = []
					// A newly opened backend has a fresh client cache. LocalFirst is not proof of disk/authority completeness.
					for (const workload of workloads(project, f.app, data)) {
						const local = await reopened.all(workload.query, { tier: 'local-first' })
						const begin = performance.now(),
							rows = await reopened.all(workload.query, { tier: 'remote' })
						const remoteMs = performance.now() - begin
						check(workload, rows)
						check(workload, await reopened.all(workload.query, { tier: 'local-first' }))
						reopenQueries.push({
							name: workload.name,
							initialLocalRows: local.length,
							confirmedRows: rows.length,
							remoteMs
						})
					}
					const report = {
						pass,
						size,
						project,
						variant,
						sourceHash: f.sourceHash,
						candidates: f.indexes,
						samples,
						startupMs,
						seedMs,
						storeBytes,
						queries: measurements,
						live: liveResult,
						writes20: writes,
						reopenMs,
						reopenQueries
					}
					results.push(report)
					await writeFile(
						output,
						JSON.stringify(
							{
								node: process.version,
								baseline: '780e7ece',
								method:
									'separate native SQLite authority stores; full unchanged app permissions; local-first and remote request-scoped reads; alternating variant order; no browser replica or network timing',
								results
							},
							null,
							2
						) + '\n'
					)
					console.info(
						JSON.stringify({
							completed: {
								pass,
								size,
								project,
								variant,
								seedMs,
								queries: measurements.map((q) => ({
									name: q.name,
									localP50Ms: q['local-first'].p50Ms,
									remoteP50Ms: q.remote.p50Ms
								}))
							}
						})
					)
				} finally {
					await jazz.close()
					await rm(f.scratch, { recursive: true, force: true })
					await rm(f.output, { force: true })
				}
			}
