import { expect, it } from 'vitest'
import { createActor, toPromise, waitFor } from 'xstate'
import { createFinancePolicyFixture } from '../../../../tests/fixtures/finance-policy.js'
import { app } from '../../queries.js'
import { createAccountRenameFormOptions } from './account-rename.js'
import { createScopedFormMachine, selectScopedFormView } from '../forms/scoped-form.js'
import type { ManagementObservation } from '../../contracts/management-contract.js'

it('renames through the native transaction and retains the ledger and its history', async () => {
	const f = await createFinancePolicyFixture('account-rename-owner')
	try {
		const membership = await f.db.one(
			app.organizationMembers.where({ organizationId: f.organizationId, userId: f.userId })
		)
		const account = await f.db.one(app.accounts.where({ id: f.accountId }))
		if (!membership || !account) throw new Error('Missing account fixture')
		const transaction = await f.db
			.insert(app.transactions, {
				organizationId: f.organizationId,
				accountId: f.accountId,
				categoryId: f.categoryId,
				kind: 'expense',
				amountMinor: 125,
				currency: 'USD',
				bookedOn: '2026-12-23',
				source: 'manual'
			})
			.wait({ tier: 'global' })
		const binding = {}
		const facts: ManagementObservation = {
			binding,
			identityId: f.userId,
			organizationId: f.organizationId,
			sessionReady: true,
			loading: false,
			failed: false,
			accounts: [account],
			membership,
			grants: [],
			categories: [],
			tags: [],
			accountCategories: [],
			accountTags: []
		}
		const options = createAccountRenameFormOptions({
			binding,
			observe: () => facts,
			db: f.db,
			isCurrent: () => true
		})
		const actor = createActor(createScopedFormMachine(options), { input: facts }).start()
		try {
			await waitFor(actor, (snapshot) => selectScopedFormView(snapshot, options).canSubmit)
			actor.send({
				type: 'SUBMIT',
				values: {
					organizationId: f.organizationId,
					accountId: f.accountId,
					name: '  Everyday cash  '
				}
			})
			await waitFor(actor, (snapshot) => {
				const feedback = selectScopedFormView(snapshot, options).feedback
				return feedback.kind === 'result' && feedback.result.outcome === 'succeeded'
			})
			expect(await f.db.one(app.accounts.where({ id: f.accountId }))).toMatchObject({
				name: 'Everyday cash',
				kind: 'cash',
				currency: 'USD',
				archivedAt: null
			})
			expect(await f.db.one(app.transactions.where({ id: transaction.id }))).toMatchObject({
				accountId: f.accountId,
				amountMinor: 125,
				currency: 'USD'
			})
		} finally {
			actor.send({ type: 'SHUTDOWN' })
			await toPromise(actor)
		}
	} finally {
		await f.authority.shutdown()
	}
})
