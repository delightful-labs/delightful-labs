import { describe, expect, it } from 'vitest'
import {
	accountFilterPreference,
	accountOrderPreference,
	lastWorkspacePreference
} from './preferences.js'

const identity = '10000000-0000-4000-8000-000000000001'
const workspace = '20000000-0000-4000-8000-000000000001'
const account = '30000000-0000-4000-8000-000000000001'

describe('Finance durable preferences', () => {
	it('keeps existing unwrapped account-order records readable', () => {
		const record = accountOrderPreference(JSON.stringify([identity, workspace]))
		expect(record.decode([account])).toEqual({ status: 'found', value: [account] })
		expect(record.encode([account])).toEqual([account])
	})
	it.each([null, [], [account]])('preserves all, none and explicit filter intent: %j', (value) => {
		const record = accountFilterPreference(identity, workspace)
		expect(record.decode({ version: 1, value })).toEqual({ status: 'found', value })
		expect(record.encode(value)).toEqual({ version: 1, value })
	})
	it('distinguishes missing, invalid and supported workspace preferences', () => {
		const record = lastWorkspacePreference(identity)
		expect(record.decode(undefined)).toEqual({ status: 'missing' })
		for (const value of [null, workspace, {}, { version: 2, value: workspace }])
			expect(record.decode(value)).toEqual({ status: 'invalid' })
		expect(record.decode({ version: 1, value: workspace })).toEqual({
			status: 'found',
			value: workspace
		})
	})
	it('rejects invalid account IDs on read and write', () => {
		const filter = accountFilterPreference(identity, workspace)
		expect(filter.decode({ version: 1, value: ['invalid'] })).toEqual({ status: 'invalid' })
		expect(() => filter.encode(['invalid'])).toThrow()
		const order = accountOrderPreference('order')
		expect(order.decode(['invalid'])).toEqual({ status: 'invalid' })
		expect(() => order.encode(['invalid'])).toThrow()
	})
	it('rejects invalid scope identifiers before native storage is requested', () => {
		expect(() => lastWorkspacePreference('invalid')).toThrow()
		expect(() => accountFilterPreference(identity, 'invalid')).toThrow()
	})
})
