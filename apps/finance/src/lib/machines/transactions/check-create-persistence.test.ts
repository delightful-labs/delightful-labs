import { describe, expect, it, vi } from 'vitest'
import { toPromise } from 'xstate'
import { app } from '#lib/queries.js'
import { fixture, input } from './check-create-persistence.test-support.js'

describe('Check creation persistence', () => {
	it('creates only the Check with the caller ID and waits for local persistence', async () => {
		const f = fixture()
		const settled = Promise.withResolvers<void>()
		f.wait.mockReturnValue(settled.promise)
		const actor = f.start()
		await vi.waitFor(() => expect(f.wait).toHaveBeenCalledOnce())
		expect(actor.getSnapshot().status).toBe('active')
		expect(f.insert).toHaveBeenCalledExactlyOnceWith(
			app.checks,
			{
				...input.values,
				checkNumber: '101',
				payerName: null,
				bankName: null,
				memoOnCheck: null
			},
			{ id: input.id }
		)
		expect(f.wait).toHaveBeenCalledWith({ tier: 'local' })
		settled.resolve()
		await expect(toPromise(actor)).resolves.toEqual({
			outcome: 'succeeded',
			checkId: input.id,
			settlement: 'locallyPersisted'
		})
		expect(f.rollback).not.toHaveBeenCalled()
		expect(actor.getSnapshot().context.record.request).toBeUndefined()
		expect(actor.getSnapshot().children).toEqual({})
	})

	it.each([
		{ ...input, id: 'invalid' },
		{ ...input, values: { ...input.values, checkNumber: ' ' } },
		{ ...input, values: { ...input.values, checkDate: '2026-02-30' } },
		{ ...input, values: { ...input.values, organizationId: 'invalid' } }
	])('rejects invalid input without opening a write: %j', async (values) => {
		const f = fixture()
		await expect(toPromise(f.start(values))).resolves.toMatchObject({
			outcome: 'failed',
			settlement: 'notStarted'
		})
		expect(f.beginTransaction).not.toHaveBeenCalled()
	})
})
