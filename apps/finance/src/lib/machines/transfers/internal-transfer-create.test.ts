import { afterEach, describe, expect, it, vi } from 'vitest'
import { stableUuid } from '#lib/domain/stable-uuid.js'
import { Transaction } from 'jazz-tools'
import { app } from '#lib/queries.js'
import { createInternalTransferCreateMachine } from './internal-transfer-create.js'
import { createActor, waitFor } from 'xstate'

const organizationId = '11111111-1111-4111-8111-111111111111'
const identityId = '22222222-2222-4222-8222-222222222222'
const expenseAccountId = '33333333-3333-4333-8333-333333333333'
const incomeAccountId = '44444444-4444-4444-8444-444444444444'
const expenseTransactionId: ReturnType<typeof crypto.randomUUID> =
	'55555555-5555-4555-8555-555555555555'
const incomeTransactionId: ReturnType<typeof crypto.randomUUID> =
	'66666666-6666-4666-8666-666666666666'
const transferId: ReturnType<typeof crypto.randomUUID> = '77777777-7777-4777-8777-777777777777'
const actors: ReturnType<typeof createActor>[] = []

afterEach(() => {
	for (const actor of actors.splice(0)) actor.stop()
	vi.restoreAllMocks()
})

function fixture(
	options: {
		incomeCurrency?: string
		expenseCurrency?: string
		submittedIncomeCurrency?: string
		submittedExpenseCurrency?: string
		expenseAmountMinor?: number
		incomeAmountMinor?: number
		description?: string
		attachments?: readonly File[]
		legacy?: boolean
	} = {}
) {
	const tx = new Transaction('mergeable', () => {
		throw new Error('Fixture must not open a Jazz runtime')
	})
	const expenseAccount = {
		id: expenseAccountId,
		organizationId,
		name: 'Checking',
		kind: 'bank',
		currency: options.expenseCurrency ?? 'USD',
		archivedAt: null
	}
	const incomeAccount = {
		id: incomeAccountId,
		organizationId,
		name: 'Card',
		kind: 'card',
		currency: options.incomeCurrency ?? 'USD',
		archivedAt: null
	}
	const membership = {
		id: '88888888-8888-4888-8888-888888888888',
		organizationId,
		userId: identityId,
		profileId: null,
		role: 'owner',
		accountAccessMode: 'all'
	}
	const expenseCategory = {
		id: '99999999-9999-4999-8999-999999999999',
		organizationId,
		name: 'Transfer',
		systemPurpose: 'transfer',
		kind: 'expense',
		isSystem: true,
		archivedAt: null,
		deleted: false
	}
	const incomeCategory = {
		id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
		organizationId,
		name: 'Transfer',
		systemPurpose: 'transfer',
		kind: 'income',
		isSystem: true,
		archivedAt: null,
		deleted: false
	}
	const one = vi
		.spyOn(tx, 'one')
		.mockResolvedValueOnce(expenseAccount)
		.mockResolvedValueOnce(incomeAccount)
		.mockResolvedValueOnce(membership)
	const all = vi
		.spyOn(tx, 'all')
		.mockResolvedValueOnce([])
		.mockResolvedValueOnce([
			{
				...expenseCategory,
				id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
				name: 'Uncategorized',
				systemPurpose: null
			},
			{
				...incomeCategory,
				id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
				name: 'Uncategorized',
				systemPurpose: null
			},
			...(options.legacy ? [] : [expenseCategory, incomeCategory])
		])
		.mockResolvedValueOnce([
			{
				id: 'expense-default',
				organizationId,
				accountId: expenseAccountId,
				categoryId: expenseCategory.id
			},
			{
				id: 'income-default',
				organizationId,
				accountId: incomeAccountId,
				categoryId: incomeCategory.id
			}
		])
	const inserted: { table: unknown; row: unknown; options: unknown }[] = []
	const insert = vi.spyOn(tx, 'insert').mockImplementation((table, row, options) => {
		inserted.push({ table, row, options })
		return { id: options?.id ?? 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' } as never
	})
	const rollback = vi.spyOn(tx, 'rollback').mockResolvedValue(true)
	const wait = vi.fn(async (): Promise<void> => undefined)
	// An unused SDK write ID may remain pending; native local settlement is sufficient.
	const commit = vi.fn(() => ({ txId: new Promise<string>(() => {}), wait }))
	const beginTransaction = vi.fn(() => ({
		one: tx.one.bind(tx),
		all: tx.all.bind(tx),
		insert: tx.insert.bind(tx),
		commit,
		rollback: tx.rollback.bind(tx)
	}))
	const ids = [expenseTransactionId, incomeTransactionId, transferId]
	vi.spyOn(crypto, 'randomUUID').mockImplementation(() => {
		const id = ids.shift()
		if (!id) throw new Error('Unexpected identifier allocation')
		return id
	})
	const actor = createActor(createInternalTransferCreateMachine(), {
		input: {
			db: { beginTransaction },
			identityId,
			organizationId,
			expenseAccountId,
			incomeAccountId,
			expenseAmountMinor: options.expenseAmountMinor ?? 100,
			incomeAmountMinor: options.incomeAmountMinor ?? 100,
			expenseCurrency: options.submittedExpenseCurrency ?? options.expenseCurrency ?? 'USD',
			incomeCurrency: options.submittedIncomeCurrency ?? options.incomeCurrency ?? 'USD',
			bookedOn: '2026-10-25',
			description: options.description,
			attachments: options.attachments
		}
	})
	actors.push(actor)
	return {
		actor: actor.start(),
		beginTransaction,
		one,
		all,
		insert,
		inserted,
		rollback,
		wait,
		commit
	}
}

describe('internal transfer create machine', () => {
	it.each(['read', 'stage', 'commit', 'local'] satisfies string[])(
		'reports a %s failure without replaying the operation',
		async (phase) => {
			const f = fixture(),
				error = new Error('storage unavailable')
			if (phase === 'read') f.one.mockReset().mockRejectedValueOnce(error)
			if (phase === 'stage')
				f.insert.mockImplementationOnce(() => {
					throw error
				})
			if (phase === 'commit')
				f.commit.mockImplementationOnce(() => {
					throw error
				})
			if (phase === 'local') f.wait.mockRejectedValueOnce(error)
			const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')
			const issued = phase === 'commit' || phase === 'local'
			expect(done.output).toEqual({
				outcome: 'unavailable',
				settlement: issued ? 'unresolved' : 'notStarted',
				error
			})
			expect(f.beginTransaction).toHaveBeenCalledOnce()
			expect(f.commit).toHaveBeenCalledTimes(issued ? 1 : 0)
			expect(f.rollback).toHaveBeenCalledTimes(issued ? 0 : 1)
		}
	)

	it('waits for every related read before rolling back a failed snapshot', async () => {
		const f = fixture(),
			pending = Promise.withResolvers<null>(),
			error = new Error('first read failed')
		f.one
			.mockReset()
			.mockRejectedValueOnce(error)
			.mockReturnValueOnce(pending.promise)
			.mockResolvedValueOnce(null)
		await vi.waitFor(() => expect(f.all).toHaveBeenCalledTimes(3))
		expect(f.actor.getSnapshot().status).toBe('active')
		expect(f.rollback).not.toHaveBeenCalled()
		pending.resolve(null)
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')
		expect(done.output).toEqual({ outcome: 'unavailable', settlement: 'notStarted', error })
		expect(f.rollback).toHaveBeenCalledOnce()
		expect(f.commit).not.toHaveBeenCalled()
	})

	it.each(['CANCEL', 'INVALIDATE', 'SHUTDOWN'] satisfies ('CANCEL' | 'INVALIDATE' | 'SHUTDOWN')[])(
		'drains a pending read before handling %s and prevents commit',
		async (type) => {
			const f = fixture(),
				pending = Promise.withResolvers<null>()
			f.one.mockReset().mockReturnValueOnce(pending.promise).mockResolvedValue(null)
			await vi.waitFor(() => expect(f.one).toHaveBeenCalledTimes(3))
			f.actor.send({ type })
			expect(f.actor.getSnapshot().status).toBe('active')
			expect(f.rollback).not.toHaveBeenCalled()
			pending.resolve(null)
			const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')
			expect(done.output).toEqual({
				outcome:
					type === 'SHUTDOWN' ? 'closed' : type === 'INVALIDATE' ? 'scopeChanged' : 'cancelled',
				settlement: 'notStarted'
			})
			expect(f.rollback).toHaveBeenCalledOnce()
			expect(f.commit).not.toHaveBeenCalled()
			expect(f.inserted).toHaveLength(0)
		}
	)

	it('creates both ordinary transactions and their transfer in one local transaction', async () => {
		const f = fixture()
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')

		expect(done.output).toEqual({
			outcome: 'succeeded',
			settlement: 'locallyPersisted',
			transferId,
			expenseTransactionId,
			incomeTransactionId
		})
		expect(f.beginTransaction).toHaveBeenCalledOnce()
		expect(f.one).toHaveBeenCalledTimes(3)
		expect(f.all).toHaveBeenCalledTimes(3)
		expect(f.inserted).toHaveLength(3)
		expect(f.inserted.map(({ table }) => table)).toEqual([
			app.transactions,
			app.transactions,
			app.internalTransfers
		])
		expect(f.inserted.map(({ row }) => row)).toEqual([
			expect.objectContaining({
				organizationId,
				accountId: expenseAccountId,
				categoryId: '99999999-9999-4999-8999-999999999999',
				kind: 'expense',
				amountMinor: 100,
				currency: 'USD',
				bookedOn: '2026-10-25',
				internalTransferId: transferId
			}),
			expect.objectContaining({
				organizationId,
				accountId: incomeAccountId,
				categoryId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
				kind: 'income',
				amountMinor: 100,
				currency: 'USD',
				bookedOn: '2026-10-25',
				internalTransferId: transferId
			}),
			expect.objectContaining({
				organizationId,
				expenseTransactionId,
				incomeTransactionId,
				expenseAccountId,
				incomeAccountId,
				expenseAmountMinor: 100,
				expenseCurrency: 'USD',
				incomeAmountMinor: 100,
				incomeCurrency: 'USD'
			})
		])
		expect(f.commit).toHaveBeenCalledOnce()
		expect(f.wait).toHaveBeenCalledOnce()
		expect(f.rollback).not.toHaveBeenCalled()
	})

	it.each([
		{ description: '  Move money to savings  ', expected: 'Move money to savings' },
		{ description: '   ', expected: null },
		{ description: '', expected: null },
		{ description: undefined, expected: null }
	])('writes description $description to both transactions', async ({ description, expected }) => {
		const f = fixture({ ...(description === undefined ? {} : { description }) })
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')

		expect(done.output).toMatchObject({ outcome: 'succeeded' })
		expect(
			f.inserted.filter(({ table }) => table === app.transactions).map(({ row }) => row)
		).toEqual([
			expect.objectContaining({ kind: 'expense', description: expected }),
			expect.objectContaining({ kind: 'income', description: expected })
		])
		expect(f.commit).toHaveBeenCalledOnce()
	})

	it('adds stable Transfer categories and account links for an existing workspace in the same commit', async () => {
		const f = fixture({ legacy: true })
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')
		expect(done.output).toMatchObject({ outcome: 'succeeded' })
		const expenseCategoryId = await stableUuid(organizationId, 'category:expense:transfer')
		const incomeCategoryId = await stableUuid(organizationId, 'category:income:transfer')
		expect(f.inserted.filter(({ table }) => table === app.categories)).toEqual([
			expect.objectContaining({
				options: { id: expenseCategoryId },
				row: expect.objectContaining({
					kind: 'expense',
					name: 'Transfer',
					isSystem: true,
					systemPurpose: 'transfer'
				})
			}),
			expect.objectContaining({
				options: { id: incomeCategoryId },
				row: expect.objectContaining({
					kind: 'income',
					name: 'Transfer',
					isSystem: true,
					systemPurpose: 'transfer'
				})
			})
		])
		expect(
			f.inserted.filter(({ table }) => table === app.transactions).map(({ row }) => row)
		).toEqual([
			expect.objectContaining({ categoryId: expenseCategoryId }),
			expect.objectContaining({ categoryId: incomeCategoryId })
		])
		expect(
			f.inserted.filter(({ table }) => table === app.accountCategories).map(({ row }) => row)
		).toEqual([
			expect.objectContaining({ accountId: expenseAccountId, categoryId: expenseCategoryId }),
			expect.objectContaining({ accountId: incomeAccountId, categoryId: incomeCategoryId })
		])
		expect(f.commit).toHaveBeenCalledOnce()
	})

	it('stages the same image bytes separately for both transactions in the atomic commit', async () => {
		const bytes = new Uint8Array([1, 2, 3, 4])
		const f = fixture({ attachments: [new File([bytes], 'receipt.png', { type: 'image/png' })] })
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')
		expect(done.output).toMatchObject({ outcome: 'succeeded' })
		expect(f.inserted.filter(({ table }) => table === app.files).map(({ row }) => row)).toEqual([
			expect.objectContaining({
				transactionId: expenseTransactionId,
				fileName: 'receipt.png',
				mimeType: 'image/png',
				sizeBytes: 4,
				data: bytes
			}),
			expect.objectContaining({
				transactionId: incomeTransactionId,
				fileName: 'receipt.png',
				mimeType: 'image/png',
				sizeBytes: 4,
				data: bytes
			})
		])
		expect(f.inserted.filter(({ table }) => table === app.transactionAttachments)).toHaveLength(2)
		expect(f.commit).toHaveBeenCalledOnce()
		expect(done.context.images).toEqual([])
	})

	it('rejects invalid attachments before opening a transaction', async () => {
		const f = fixture({ attachments: [new File(['text'], 'receipt.txt', { type: 'text/plain' })] })
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')
		expect(done.output).toMatchObject({ outcome: 'invalid', settlement: 'notStarted' })
		expect(f.beginTransaction).not.toHaveBeenCalled()
	})

	it.each(['CANCEL', 'SHUTDOWN'] satisfies ('CANCEL' | 'SHUTDOWN')[])(
		'honors %s while reading an image before any database write',
		async (type) => {
			const file = new File(['image'], 'receipt.png', { type: 'image/png' })
			const pending = Promise.withResolvers<ArrayBuffer>()
			const read = vi.spyOn(file, 'arrayBuffer').mockReturnValue(pending.promise)
			const f = fixture({ attachments: [file] })
			await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
			f.actor.send({ type })
			pending.resolve(new ArrayBuffer(5))
			const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')
			expect(done.output).toMatchObject({
				outcome: type === 'CANCEL' ? 'cancelled' : 'closed',
				settlement: 'notStarted'
			})
			expect(f.beginTransaction).not.toHaveBeenCalled()
			expect(done.context.images).toEqual([])
		}
	)

	it('does not open a transaction when reading an image fails', async () => {
		const file = new File(['image'], 'receipt.png', { type: 'image/png' })
		vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new Error('file unavailable'))
		const f = fixture({ attachments: [file] })
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')
		expect(done.output).toMatchObject({ outcome: 'unavailable', settlement: 'notStarted' })
		expect(f.beginTransaction).not.toHaveBeenCalled()
	})

	it('records separately entered amounts and currencies for different-currency accounts', async () => {
		const f = fixture({
			incomeCurrency: 'TZS',
			expenseAmountMinor: 2500,
			incomeAmountMinor: 65000,
			description: 'Currency exchange'
		})
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')

		expect(done.output).toMatchObject({ outcome: 'succeeded' })
		expect(f.inserted.map(({ row }) => row)).toEqual([
			expect.objectContaining({
				amountMinor: 2500,
				currency: 'USD',
				description: 'Currency exchange'
			}),
			expect.objectContaining({
				amountMinor: 65000,
				currency: 'TZS',
				description: 'Currency exchange'
			}),
			expect.objectContaining({
				expenseAmountMinor: 2500,
				expenseCurrency: 'USD',
				incomeAmountMinor: 65000,
				incomeCurrency: 'TZS'
			})
		])
	})

	it('rejects inconsistent amounts when both selected accounts use one currency', async () => {
		const f = fixture({ expenseAmountMinor: 100, incomeAmountMinor: 101 })
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')

		expect(done.output).toMatchObject({ outcome: 'incompatible', settlement: 'notStarted' })
		expect(f.inserted).toHaveLength(0)
		expect(f.commit).not.toHaveBeenCalled()
		expect(f.rollback).toHaveBeenCalledOnce()
	})

	it('rejects submitted currencies that do not match the selected accounts', async () => {
		const f = fixture({ incomeCurrency: 'TZS', submittedIncomeCurrency: 'USD' })
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')

		expect(done.output).toMatchObject({ outcome: 'incompatible', settlement: 'notStarted' })
		expect(f.inserted).toHaveLength(0)
	})
})

it.each(['CANCEL', 'SHUTDOWN'] satisfies ('CANCEL' | 'SHUTDOWN')[])(
	'drains an issued create write through local settlement after %s without awaiting metadata',
	async (type) => {
		const f = fixture(),
			pending = Promise.withResolvers<void>()
		f.wait.mockImplementation(() => pending.promise)
		await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
		f.actor.send({ type })
		expect(f.actor.getSnapshot().status).toBe('active')
		expect(f.rollback).not.toHaveBeenCalled()
		pending.resolve()
		const done = await waitFor(f.actor, (snapshot) => snapshot.status === 'done')
		expect(done.output).toMatchObject({
			outcome: 'succeeded',
			settlement: 'locallyPersisted',
			transferId
		})
		expect(f.commit).toHaveBeenCalledOnce()
		expect(f.wait).toHaveBeenCalledWith({ tier: 'local' })
		expect(f.rollback).not.toHaveBeenCalled()
	}
)
