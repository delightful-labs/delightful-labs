import { beforeAll, afterAll, expect, it, vi } from 'vitest'
import { createPolicyTestApp, testApp, type PolicyTestApp } from 'jazz-tools/testing'
import { jazzReceiptTransactionLifecycle, jazzTransactionReceipt } from './transaction.js'

const app = testApp({ tables: { notes: { columns: { text: 'string' } } } })
let fixture: PolicyTestApp
beforeAll(async () => {
	fixture = await createPolicyTestApp(
		app,
		{
			tables: { notes: { read: 'true', insert: 'true', update: 'true', delete: 'true' } }
		},
		expect
	)
})
afterAll(async () => {
	await fixture?.shutdown()
})
it('projects the actual issued native receipt and checks scope before acquisition and commit', async () => {
	const db = fixture.as({ user_id: 'native-transaction', authMode: 'device-account', claims: {} })
	let current = false
	const beginTransaction = vi.fn(() => db.beginTransaction())
	const lifecycle = jazzReceiptTransactionLifecycle({ beginTransaction }, () => current)
	expect(() => lifecycle.open()).toThrow('scope expired')
	expect(beginTransaction).not.toHaveBeenCalled()
	current = true
	const resource = lifecycle.open(),
		id = crypto.randomUUID()
	resource.tx.insert(app.notes, { text: 'native intent' }, { id })
	const receipt = jazzTransactionReceipt(resource)
	expect(() => receipt.global()).toThrow('Missing committed receipt')
	current = false
	expect(() => lifecycle.commit(resource)).toThrow('scope expired')
	current = true
	const write = await lifecycle.commit(resource)
	await lifecycle.persistLocal(write)
	await receipt.global()
	expect(await db.one(app.notes.where({ id }))).toMatchObject({ text: 'native intent' })
	expect(beginTransaction).toHaveBeenCalledOnce()
})
