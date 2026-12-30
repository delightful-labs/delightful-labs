import { afterEach, expect, it, vi } from 'vitest'
import { createPolicyTestApp, type PolicyTestApp } from 'jazz-tools/testing'
import { createActor, toPromise } from 'xstate'
import { app } from '../../queries.js'
import permissions from '../../jazz.permissions.json' with { type: 'json' }
import { createInternalTransferCreateMachine } from './internal-transfer-create.js'
import { createInternalTransferEditMachine } from './internal-transfer-edit.js'

let fixture: PolicyTestApp | undefined
const owner = {
	user_id: 'transfer-owner',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession
const member = {
	user_id: 'transfer-member',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession
const reader = {
	user_id: 'transfer-reader',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession
const viewer = {
	user_id: 'transfer-viewer',
	authMode: 'device-account',
	claims: {}
} satisfies import('jazz-tools/testing').PolicyTestSession

afterEach(async () => {
	vi.restoreAllMocks()
	await fixture?.shutdown()
	fixture = undefined
})

async function seed() {
	fixture = await createPolicyTestApp(app, permissions, expect)
	const organizationId = crypto.randomUUID(),
		expenseAccountId = crypto.randomUUID(),
		incomeAccountId = crypto.randomUUID()
	const ownerId = fixture.accountFor(owner)
	await fixture.seed((db) => {
		return db.insert(
			app.organizations,
			{ name: 'Existing workspace', ownerId, kind: 'personal', defaultCurrency: 'USD' },
			{ id: organizationId }
		)
	})
	for (const [identity, role] of [
		[owner, 'owner'],
		[member, 'member'],
		[reader, 'member'],
		[viewer, 'viewer']
	] satisfies [typeof owner, 'owner' | 'member' | 'viewer'][]) {
		const userId = fixture.accountFor(identity)
		await fixture.seed((db) => {
			return db.insert(app.organizationMembers, {
				organizationId,
				userId,
				role,
				accountAccessMode: role === 'owner' ? 'all' : 'selected'
			})
		})
	}
	for (const id of [expenseAccountId, incomeAccountId])
		await fixture.seed((db) => {
			return db.insert(
				app.accounts,
				{ organizationId, name: id, kind: 'bank', currency: 'USD' },
				{ id }
			)
		})
	for (const identity of [member, reader, viewer]) {
		const userId = fixture.accountFor(identity)
		for (const accountId of identity === reader
			? [expenseAccountId]
			: [expenseAccountId, incomeAccountId])
			await fixture.seed((db) => {
				return db.insert(app.accountMemberships, {
					organizationId,
					userId,
					accountId,
					access: identity === member || identity === reader ? 'write' : 'read',
					canDelete: false
				})
			})
	}
	return { organizationId, expenseAccountId, incomeAccountId }
}

async function paired() {
	const scope = await seed()
	if (!fixture) throw new Error('Missing fixture')
	const db = fixture.as(owner)
	const created = await toPromise(
		createActor(createInternalTransferCreateMachine(), {
			input: {
				db,
				identityId: fixture.accountFor(owner),
				...scope,
				expenseAmountMinor: 100,
				incomeAmountMinor: 100,
				expenseCurrency: 'USD',
				incomeCurrency: 'USD',
				bookedOn: '2026-12-24',
				description: 'Original'
			}
		}).start()
	)
	if (created.outcome !== 'succeeded') throw new Error('Could not seed pair')
	return { ...scope, db, created }
}

it.each([owner, member])(
	'edits either endpoint, shared amounts/descriptions/images and native transfer facts through staged writes for $user_id',
	async (identity) => {
		const f = await paired()
		if (!fixture) throw new Error('Missing fixture')
		const db = fixture.as(identity)
		for (const transactionId of [f.created.expenseTransactionId, f.created.incomeTransactionId]) {
			const before = await db.one(app.transactions.where({ id: transactionId }), { tier: 'remote' })
			if (!before) throw new Error('Missing endpoint')
			const result = await toPromise(
				createActor(createInternalTransferEditMachine(), {
					input: {
						db,
						identityId: fixture.accountFor(identity),
						organizationId: f.organizationId,
						transferId: before.internalTransferId ?? '',
						attachments: [
							new File([new Uint8Array([1, 2, 3])], 'edited.png', { type: 'image/png' })
						],
						transaction: {
							transactionId,
							mode: 'edit',
							values: {
								organizationId: f.organizationId,
								accountId: before.accountId,
								categoryId: before.categoryId,
								kind: before.kind,
								source: { source: 'manual' },
								money: { amountMinor: before.amountMinor + 25, currency: 'USD' },
								bookedOn: '2026-12-26',
								description: before.kind,
								memo: 'Side note',
								paymentMethod: 'electronic',
								checkId: null,
								tags: []
							}
						}
					}
				}).start()
			)
			expect(result).toMatchObject({ outcome: 'succeeded', settlement: 'locallyPersisted' })
			if (result.outcome !== 'succeeded') throw new Error('Transfer edit failed')
			const rows = await db.all(app.transactions.where({ organizationId: f.organizationId }), {
				tier: 'remote'
			})
			expect(rows).toHaveLength(2)
			for (const row of rows)
				expect(row).toMatchObject({
					amountMinor: before.amountMinor + 25,
					description: before.kind,
					internalTransferId: result.transferId
				})
			const transfer = await db.one(app.internalTransfers.where({ id: result.transferId }), {
				tier: 'remote'
			})
			expect(transfer).toMatchObject({
				expenseAmountMinor: before.amountMinor + 25,
				incomeAmountMinor: before.amountMinor + 25
			})
		}
		const files = await db.all(app.files, { tier: 'remote' })
		expect(files).toHaveLength(4)
		for (const file of files) expect(file.data).toEqual(new Uint8Array([1, 2, 3]))
	},
	30_000
)

it('denies a direct one-sided financial update and a mismatched transfer update', async () => {
	const f = await paired()
	await expect(
		f.db.expectDenied((db) =>
			db.update(app.transactions, f.created.expenseTransactionId, { amountMinor: 999 })
		)
	).resolves.toBeUndefined()
	await expect(
		f.db.expectDenied((db) =>
			db.update(app.internalTransfers, f.created.transferId, { expenseAmountMinor: 999 })
		)
	).resolves.toBeUndefined()
	const rows = await f.db.all(app.transactions, { tier: 'remote' })
	expect(rows.map((row) => row.amountMinor)).toEqual([100, 100])
}, 30_000)

it('refuses a writer without access to the counterpart without changing either endpoint', async () => {
	const f = await paired()
	if (!fixture) throw new Error('Missing fixture')
	const db = fixture.as(reader)
	const row = await db.one(app.transactions.where({ id: f.created.expenseTransactionId }), {
		tier: 'remote'
	})
	if (!row) throw new Error('Missing selected row')
	const result = await toPromise(
		createActor(createInternalTransferEditMachine(), {
			input: {
				db,
				identityId: fixture.accountFor(reader),
				organizationId: f.organizationId,
				transferId: f.created.transferId,
				attachments: [],
				transaction: {
					transactionId: row.id,
					values: {
						organizationId: f.organizationId,
						accountId: row.accountId,
						categoryId: row.categoryId,
						kind: row.kind,
						source: { source: 'manual' },
						money: { amountMinor: 200, currency: 'USD' },
						bookedOn: row.bookedOn,
						paymentMethod: null,
						checkId: null
					}
				}
			}
		}).start()
	)
	expect(result.outcome).toBe('unavailable')
	expect(
		(await f.db.all(app.transactions, { tier: 'remote' })).map((row) => row.amountMinor)
	).toEqual([100, 100])
}, 30_000)

it.each([2, 3, 4])(
	'resumes phase %i after a failed phase read without duplicating images or transactions',
	async (failedPhase) => {
		const f = await paired()
		if (!fixture) throw new Error('Missing fixture')
		const selected = await f.db.one(
			app.transactions.where({ id: f.created.expenseTransactionId }),
			{ tier: 'remote' }
		)
		if (!selected) throw new Error('Missing expense')
		const input = {
			db: f.db,
			identityId: fixture.accountFor(owner),
			organizationId: f.organizationId,
			transferId: f.created.transferId,
			attachments: [new File([new Uint8Array([9, 8, 7])], 'retry.png', { type: 'image/png' })],
			transaction: {
				transactionId: selected.id,
				mode: 'edit',
				values: {
					organizationId: f.organizationId,
					accountId: selected.accountId,
					categoryId: selected.categoryId,
					kind: 'expense',
					source: { source: 'manual' },
					money: { amountMinor: 225, currency: 'USD' },
					bookedOn: selected.bookedOn,
					description: 'Recovered transfer',
					paymentMethod: null,
					checkId: null
				}
			}
		} satisfies import('./internal-transfer-edit.js').InternalTransferEditInput
		const begin = f.db.beginTransaction.bind(f.db)
		let calls = 0
		vi.spyOn(f.db, 'beginTransaction').mockImplementation(() => {
			const tx = begin()
			calls += 1
			if (calls === failedPhase)
				vi.spyOn(tx, 'one').mockRejectedValueOnce(new Error('Injected phase read failure'))
			return tx
		})
		const first = await toPromise(
			createActor(createInternalTransferEditMachine(), { input }).start()
		)
		expect(first).toMatchObject({ outcome: 'recoveryRequired', settlement: 'locallyPersisted' })
		if (first.outcome !== 'recoveryRequired') throw new Error('Missing recovery checkpoint')
		expect(first.recovery.phase).toBe(
			failedPhase === 2 ? 'remove' : failedPhase === 3 ? 'edit' : 'link'
		)
		vi.restoreAllMocks()
		const resumed = await toPromise(
			createActor(createInternalTransferEditMachine(), {
				input: { ...input, recovery: first.recovery }
			}).start()
		)
		expect(resumed).toMatchObject({ outcome: 'succeeded', settlement: 'locallyPersisted' })
		if (resumed.outcome !== 'succeeded') throw new Error('Recovery failed')
		const rows = await f.db.all(app.transactions, { tier: 'remote' })
		expect(rows).toHaveLength(2)
		for (const row of rows)
			expect(row).toMatchObject({
				amountMinor: 225,
				internalTransferId: resumed.transferId,
				description: 'Recovered transfer'
			})
		expect(await f.db.all(app.files, { tier: 'remote' })).toHaveLength(2)
		expect(await f.db.all(app.transactionAttachments, { tier: 'remote' })).toHaveLength(2)
	},
	30_000
)

it('retains the existing link for metadata edits', async () => {
	const f = await paired()
	if (!fixture) throw new Error('Missing fixture')
	const selected = await f.db.one(app.transactions.where({ id: f.created.incomeTransactionId }), {
		tier: 'remote'
	})
	if (!selected) throw new Error('Missing income')
	const result = await toPromise(
		createActor(createInternalTransferEditMachine(), {
			input: {
				db: f.db,
				identityId: fixture.accountFor(owner),
				organizationId: f.organizationId,
				transferId: f.created.transferId,
				attachments: [],
				transaction: {
					transactionId: selected.id,
					values: {
						organizationId: f.organizationId,
						accountId: selected.accountId,
						categoryId: selected.categoryId,
						kind: 'income',
						source: { source: 'manual' },
						money: { amountMinor: 100, currency: 'USD' },
						bookedOn: '2026-12-30',
						description: 'New description',
						memo: 'Income only',
						paymentMethod: 'cash',
						checkId: null
					}
				}
			}
		}).start()
	)
	expect(result).toEqual({
		outcome: 'succeeded',
		settlement: 'locallyPersisted',
		transferId: f.created.transferId
	})
	const rows = await f.db.all(app.transactions, { tier: 'remote' })
	for (const row of rows)
		expect(row).toMatchObject({
			amountMinor: 100,
			description: 'New description',
			internalTransferId: f.created.transferId
		})
	expect(rows.find((row) => row.kind === 'expense')).toMatchObject({
		bookedOn: '2026-12-24',
		memo: null,
		paymentMethod: null
	})
	expect(rows.find((row) => row.kind === 'income')).toMatchObject({
		bookedOn: '2026-12-30',
		memo: 'Income only',
		paymentMethod: 'cash'
	})
}, 30_000)

it('moves an endpoint with its Check and tag assignments while preserving their identities', async () => {
	const f = await paired()
	if (!fixture) throw new Error('Missing fixture')
	const accountId = crypto.randomUUID(),
		checkId = crypto.randomUUID(),
		tagId = crypto.randomUUID()
	await fixture.seed((db) =>
		db.insert(
			app.accounts,
			{ organizationId: f.organizationId, name: 'New account', kind: 'bank', currency: 'USD' },
			{ id: accountId }
		)
	)
	await fixture.seed((db) =>
		db.insert(
			app.checks,
			{
				organizationId: f.organizationId,
				accountId: f.expenseAccountId,
				checkNumber: '123',
				checkDate: '2026-12-24'
			},
			{ id: checkId }
		)
	)
	await fixture.seed((db) =>
		db.insert(
			app.tags,
			{ organizationId: f.organizationId, kind: 'expense', name: 'Savings', categoryId: null },
			{ id: tagId }
		)
	)
	await fixture.seed((db) =>
		db.insert(app.accountTags, {
			organizationId: f.organizationId,
			accountId: f.expenseAccountId,
			tagId
		})
	)
	await fixture.seed((db) =>
		db.insert(app.transactionTags, {
			organizationId: f.organizationId,
			accountId: f.expenseAccountId,
			transactionId: f.created.expenseTransactionId,
			tagId,
			assigned: true
		})
	)
	await f.db
		.update(app.transactions, f.created.expenseTransactionId, { paymentMethod: 'check', checkId })
		.wait({ tier: 'global' })
	const selected = await f.db.one(app.transactions.where({ id: f.created.expenseTransactionId }), {
		tier: 'remote'
	})
	if (!selected) throw new Error('Missing expense')
	const result = await toPromise(
		createActor(createInternalTransferEditMachine(), {
			input: {
				db: f.db,
				identityId: fixture.accountFor(owner),
				organizationId: f.organizationId,
				transferId: f.created.transferId,
				attachments: [],
				transaction: {
					transactionId: selected.id,
					moveCheckFromAccountId: f.expenseAccountId,
					values: {
						organizationId: f.organizationId,
						accountId,
						categoryId: selected.categoryId,
						kind: 'expense',
						source: { source: 'manual' },
						money: { amountMinor: 100, currency: 'USD' },
						bookedOn: selected.bookedOn,
						paymentMethod: 'check',
						checkId,
						tags: [tagId]
					}
				}
			}
		}).start()
	)
	expect(result).toMatchObject({ outcome: 'succeeded' })
	if (result.outcome !== 'succeeded') throw new Error('Move failed')
	expect(
		await f.db.one(app.transactions.where({ id: selected.id }), { tier: 'remote' })
	).toMatchObject({ accountId, checkId, internalTransferId: result.transferId })
	expect(await f.db.one(app.checks.where({ id: checkId }), { tier: 'remote' })).toMatchObject({
		accountId,
		checkNumber: '123'
	})
	const links = await f.db.all(app.transactionTags.where({ transactionId: selected.id }), {
		tier: 'remote'
	})
	expect(links).toHaveLength(1)
	expect(links[0]).toMatchObject({ accountId, tagId, assigned: true })
	expect(await f.db.all(app.accountTags.where({ accountId }), { tier: 'remote' })).toEqual([
		expect.objectContaining({ tagId })
	])
}, 30_000)

it('retains an uncertain commit without replaying the unfinished phase', async () => {
	const f = await paired()
	if (!fixture) throw new Error('Missing fixture')
	const row = await f.db.one(app.transactions.where({ id: f.created.expenseTransactionId }), {
		tier: 'remote'
	})
	if (!row) throw new Error('Missing expense')
	const input = {
		db: f.db,
		identityId: fixture.accountFor(owner),
		organizationId: f.organizationId,
		transferId: f.created.transferId,
		attachments: [],
		transaction: {
			transactionId: row.id,
			values: {
				organizationId: f.organizationId,
				accountId: row.accountId,
				categoryId: row.categoryId,
				kind: 'expense',
				source: { source: 'manual' },
				money: { amountMinor: 500, currency: 'USD' },
				bookedOn: row.bookedOn,
				paymentMethod: null,
				checkId: null
			}
		}
	} satisfies import('./internal-transfer-edit.js').InternalTransferEditInput
	const begin = f.db.beginTransaction.bind(f.db)
	let calls = 0
	vi.spyOn(f.db, 'beginTransaction').mockImplementation(() => {
		const tx = begin()
		calls += 1
		if (calls === 3)
			vi.spyOn(tx, 'commit').mockImplementation(() => {
				throw new Error('Commit outcome unknown')
			})
		return tx
	})
	const first = await toPromise(createActor(createInternalTransferEditMachine(), { input }).start())
	expect(first).toMatchObject({
		outcome: 'recoveryRequired',
		settlement: 'unresolved',
		recovery: { phase: 'edit', phaseSettlement: 'unknown' }
	})
	if (first.outcome !== 'recoveryRequired') throw new Error('Missing recovery')
	expect(calls).toBe(3)
	vi.restoreAllMocks()
	const next = vi.spyOn(f.db, 'beginTransaction')
	const retry = await toPromise(
		createActor(createInternalTransferEditMachine(), {
			input: { ...input, recovery: first.recovery }
		}).start()
	)
	expect(retry).toEqual(first)
	expect(next).not.toHaveBeenCalled()
}, 30_000)

it('finishes restoring the pair when shutdown arrives after unlinking has started', async () => {
	const f = await paired()
	if (!fixture) throw new Error('Missing fixture')
	const row = await f.db.one(app.transactions.where({ id: f.created.expenseTransactionId }), {
		tier: 'remote'
	})
	if (!row) throw new Error('Missing expense')
	const actor = createActor(createInternalTransferEditMachine(), {
		input: {
			db: f.db,
			identityId: fixture.accountFor(owner),
			organizationId: f.organizationId,
			transferId: f.created.transferId,
			attachments: [],
			transaction: {
				transactionId: row.id,
				values: {
					organizationId: f.organizationId,
					accountId: row.accountId,
					categoryId: row.categoryId,
					kind: 'expense',
					source: { source: 'manual' },
					money: { amountMinor: 450, currency: 'USD' },
					bookedOn: row.bookedOn,
					paymentMethod: null,
					checkId: null
				}
			}
		}
	})
	let shutdown = false
	actor.subscribe((snapshot) => {
		if (snapshot.context.plan && !shutdown) {
			shutdown = true
			actor.send({ type: 'SHUTDOWN' })
		}
	})
	const result = await toPromise(actor.start())
	expect(shutdown).toBe(true)
	expect(result).toMatchObject({ outcome: 'succeeded' })
	if (result.outcome !== 'succeeded') throw new Error('Drain failed')
	const rows = await f.db.all(app.transactions, { tier: 'remote' })
	expect(rows).toHaveLength(2)
	for (const row of rows)
		expect(row).toMatchObject({ amountMinor: 450, internalTransferId: result.transferId })
}, 30_000)
