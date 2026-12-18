import { afterEach, vi } from 'vitest'
import { Transaction } from 'jazz-tools'
import { createCheckCreationMachine, type CheckCreationInput } from './check-create-persistence.js'
import { createActor } from 'xstate'

export const input: CheckCreationInput = {
	id: '11111111-1111-4111-8111-111111111111',
	values: {
		organizationId: '22222222-2222-4222-8222-222222222222',
		accountId: '33333333-3333-4333-8333-333333333333',
		checkNumber: ' 101 ',
		checkDate: '2026-10-23'
	}
}
const cleanups: (() => void)[] = []
afterEach(() => {
	for (const cleanup of cleanups.splice(0)) cleanup()
	vi.restoreAllMocks()
})
export function fixture() {
	const tx = new Transaction('mergeable', () => {
		throw new Error('Unit fixture must not open a runtime')
	})
	const insert = vi.spyOn(tx, 'insert').mockImplementation(vi.fn())
	const rollback = vi.spyOn(tx, 'rollback').mockResolvedValue(true)
	const wait = vi.fn(async (_options: { tier: 'local' }) => {})
	const commit = vi.spyOn(tx, 'commit').mockImplementation(vi.fn().mockReturnValue({ wait }))
	const beginTransaction = vi.fn(() => tx)
	const machine = createCheckCreationMachine({ beginTransaction })
	function start(values = input) {
		const actor = createActor(machine, { input: values })
		cleanups.push(() => actor.stop())
		return actor.start()
	}
	return { tx, insert, rollback, wait, commit, beginTransaction, machine, start }
}
