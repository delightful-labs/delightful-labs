import { describe, expect, it } from 'vitest'
import { assess, brokenRecords, membership, records, scope } from './workspace-integrity.fixture.js'

describe('workspace integrity assessment', () => {
	it('accepts consistent profile and membership records without category data', () => {
		expect(assess().output).toEqual({ outcome: 'complete' })
	})
	for (const role of ['owner', 'admin', 'member', 'viewer'] satisfies (typeof membership.role)[]) {
		it(`allows ${role} to repair the existing profile link`, () => {
			const result = assess({ records: brokenRecordsWithRole(role) })
			expect(result.value).toBe('repair')
			expect(result.output).toEqual({
				outcome: 'repair',
				plan: {
					profileLink: { membershipId: membership.id, profileId: scope.profileId }
				}
			})
		})
	}
	for (const role of ['member', 'viewer'] satisfies (typeof membership.role)[]) {
		it(`repairs an outdated ${role} link without relying on workspace ownership`, () => {
			const snapshot = records({ memberships: [{ ...membership, role, profileId: membership.id }] })
			expect(snapshot.organizations[0]?.ownerId).not.toBe(scope.userId)
			expect(assess({ records: snapshot }).output).toEqual({
				outcome: 'repair',
				plan: { profileLink: { membershipId: membership.id, profileId: scope.profileId } }
			})
		})
	}
	for (const [name, snapshot] of [
		['missing membership', records({ memberships: [] })],
		['missing workspace', records({ organizations: [] })],
		['missing profile', records({ profiles: [] })]
	] satisfies [string, ReturnType<typeof records>][]) {
		it(`reports ${name} without planning replacement records`, () => {
			expect(assess({ records: snapshot }).value).toBe('unavailable')
		})
	}
	it('rejects duplicate or mismatched login profiles and memberships', () => {
		const snapshot = records()
		expect(
			assess({ records: records({ profiles: [...snapshot.profiles, ...snapshot.profiles] }) })
				.output
		).toEqual({ outcome: 'conflict', reason: 'profileAmbiguous' })
		expect(assess({ profileId: membership.id }).value).toBe('conflict')
		expect(assess({ records: records({ memberships: [membership, membership] }) }).output).toEqual({
			outcome: 'conflict',
			reason: 'membershipAmbiguous'
		})
		expect(
			assess({ records: records({ memberships: [{ ...membership, userId: membership.id }] }) })
				.value
		).toBe('conflict')
	})
})

function brokenRecordsWithRole(role: typeof membership.role) {
	return { ...brokenRecords(), memberships: [{ ...membership, profileId: null, role }] }
}
