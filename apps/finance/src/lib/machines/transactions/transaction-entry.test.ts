import { describe, expect, it } from 'vitest'
import {
	createTransactionEntryAvailability,
	selectTransactionEntryAvailability,
	transactionEntryScope,
	sameTransactionEntryScope,
	applicableTransactionTags,
	applicableTransactionCategories,
	transactionAccountOptions
} from './transaction-entry.js'
import type { TransactionEntryObservation } from '#lib/contracts/transaction-entry-contract.js'
import type { Tag } from '#lib/queries.js'
import { initialTransition } from 'xstate'

const binding = {}
const organizationId = '22222222-2222-4222-8222-222222222222'
function facts(): TransactionEntryObservation {
	return {
		binding,
		identityId: 'user',
		organizationId,
		kind: 'expense',
		sessionReady: true,
		loading: false,
		failed: false,
		membership: {
			id: 'member',
			userId: 'user',
			organizationId,
			role: 'member',
			accountAccessMode: 'selected',
			profileId: null
		},
		grants: [{ accountId: '11111111-1111-4111-8111-111111111111', access: 'write' }],
		accounts: [
			{
				id: '11111111-1111-4111-8111-111111111111',
				organizationId,
				name: 'Wallet',
				kind: 'cash',
				currency: 'USD',
				archivedAt: null
			}
		],
		categories: [
			{
				id: '33333333-3333-4333-8333-333333333333',
				organizationId,
				name: 'Food',
				kind: 'expense',
				isSystem: false,
				archivedAt: null,

				deleted: false
			}
		],
		accountCategories: [
			{
				id: 'availability',
				organizationId,
				accountId: '11111111-1111-4111-8111-111111111111',
				categoryId: '33333333-3333-4333-8333-333333333333'
			}
		],
		accountTags: [],
		tags: []
	}
}

function readiness(observation: TransactionEntryObservation) {
	return selectTransactionEntryAvailability(
		initialTransition(createTransactionEntryAvailability(binding), {
			revision: 1,
			facts: observation
		})[0]
	).readiness
}

describe('transaction entry availability', () => {
	it.each([{}, { transaction: null }])(
		'keeps a pending edit loading before a record is available (case %#)',
		(selected) => {
			expect(
				readiness({ ...facts(), ...selected, transactionId: 'transaction', loading: true })
			).toEqual({ kind: 'blocked', reason: 'loading' })
		}
	)
	it('distinguishes a resolved empty transaction from a failed read', () => {
		const missing = { ...facts(), transactionId: 'transaction', transaction: null }
		expect(readiness(missing)).toEqual({ kind: 'blocked', reason: 'transactionUnavailable' })
		expect(readiness({ ...missing, failed: true, loading: true })).toEqual({
			kind: 'blocked',
			reason: 'loadFailed'
		})
	})
	it.each([
		{ accounts: [] },
		{ membership: null },
		{ grants: [] },
		{ categories: [] }
	] satisfies Partial<TransactionEntryObservation>[])(
		'reports an absent selected transaction before edit prerequisites (case %#)',
		(prerequisites) => {
			const missing = {
				...facts(),
				...prerequisites,
				transactionId: 'transaction',
				transaction: null
			}
			expect(readiness(missing)).toEqual({ kind: 'blocked', reason: 'transactionUnavailable' })
			expect(readiness({ ...missing, loading: true })).toEqual({
				kind: 'blocked',
				reason: 'loading'
			})
		}
	)
	it('does not require a transaction record for creation', () => {
		expect(readiness({ ...facts(), transactionId: null, transaction: null })).toEqual({
			kind: 'ready'
		})
	})

	it('selects account availability and rejects a private category in a shared-account intent', () => {
		const f = facts(),
			account = f.accounts[0],
			category = f.categories[0]
		if (!account || !category) throw new Error('Missing catalog fixture')
		const scoped = { ...category, id: crypto.randomUUID() }
		const intent = {
			organizationId,
			accountId: account.id,
			categoryId: category.id,
			kind: 'expense',
			bookedOn: '2026-12-12',
			money: { amountMinor: 1234, currency: 'USD' },
			source: { source: 'manual' },
			paymentMethod: null,
			checkId: null
		} satisfies NonNullable<TransactionEntryObservation['intent']>
		const observation: TransactionEntryObservation = {
			...f,
			accounts: [account],
			accountCategories: [
				{ id: 'available', organizationId, accountId: account.id, categoryId: scoped.id }
			],
			categories: [category, scoped],
			intent
		}
		expect(applicableTransactionCategories(observation, account.id)).toEqual([scoped])
		expect(readiness(observation)).toEqual({ kind: 'blocked', reason: 'unavailableReference' })
		expect(readiness({ ...observation, intent: { ...intent, categoryId: scoped.id } })).toEqual({
			kind: 'ready'
		})
	})
	it('requires an active session, workspace, writable account, and category', () => {
		expect(readiness(facts())).toEqual({ kind: 'ready' })
		expect(readiness({ ...facts(), sessionReady: false })).toEqual({
			kind: 'blocked',
			reason: 'sessionUnavailable'
		})
		expect(readiness({ ...facts(), organizationId: null })).toEqual({
			kind: 'blocked',
			reason: 'selectWorkspace'
		})
		expect(readiness({ ...facts(), grants: [] })).toEqual({ kind: 'blocked', reason: 'readOnly' })
	})

	it('scopes edit capabilities to the exact transaction', () => {
		const initial = transactionEntryScope({ ...facts(), transactionId: 'transaction' })
		expect(
			sameTransactionEntryScope(
				initial,
				transactionEntryScope({ ...facts(), transactionId: 'transaction' })
			)
		).toBe(true)
		expect(
			sameTransactionEntryScope(
				initial,
				transactionEntryScope({ ...facts(), transactionId: 'other' })
			)
		).toBe(false)
	})

	it('only offers tags compatible with the active organization and transaction kind', () => {
		const compatible = {
			id: 'tag',
			organizationId,
			name: 'Food',
			kind: 'expense',
			categoryId: null,
			archivedAt: null
		} satisfies Tag
		const observation = {
			...facts(),
			accountTags: ['tag', 'income', 'archived'].map((tagId) => ({
				id: tagId,
				organizationId,
				accountId: '11111111-1111-4111-8111-111111111111',
				tagId
			})),
			tags: [
				compatible,
				{ ...compatible, id: 'income', kind: 'income' } satisfies Tag,
				{ ...compatible, id: 'archived', archivedAt: new Date() } satisfies Tag,
				{ ...compatible, id: 'foreign', organizationId: 'other' } satisfies Tag
			]
		}
		expect(applicableTransactionTags(observation)).toEqual([compatible])
	})
})

it('keeps the per-account ordinary default when Transfer is the first system category', () => {
	const observation = facts()
	const base = observation.categories[0]
	if (!base) throw new Error('Missing category fixture')
	const transfer = {
		...base,
		id: 'transfer',
		isSystem: true,
		systemPurpose: 'transfer'
	} satisfies import('#lib/queries.js').Category
	const ordinary = { ...base, id: 'uncategorized', isSystem: true, systemPurpose: null }
	const accountId = observation.accounts[0]?.id ?? ''
	const selected = transactionAccountOptions({
		...observation,
		categories: [transfer, ordinary],
		accountCategories: [
			{ id: 'transfer-link', organizationId, accountId, categoryId: transfer.id },
			{ id: 'ordinary-link', organizationId, accountId, categoryId: ordinary.id }
		]
	})
	expect(selected[0]?.defaultCategoryId).toBe(ordinary.id)
	expect(selected[0]?.categories.map((category) => category.id)).toEqual([transfer.id, ordinary.id])
})
